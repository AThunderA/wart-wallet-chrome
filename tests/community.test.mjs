import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { address, generate, seal, openVault, sign } from "../src/core.ts";
import * as net from "../src/network.ts";
const k = generate(),
  a = address(k),
  to = address(generate()),
  pin = "aa".repeat(32);
const head = {
  height: 99,
  pinHeight: 96,
  hash: "ab".repeat(32),
  pinHash: pin,
  synced: true,
};
const ok = (data) => Response.json({ code: 0, data });
const missing = () => Response.json({ code: 57, error: "not found" });
test("history: direct transactions, three types, malformed and 15-row cap", async () => {
  const row = { txHash: pin, toAddress: a, fromAddress: to, amount: "1" };
  let transactions = {
    transfers: [row, { ...row, fromAddress: a, toAddress: to }],
    rewards: [row],
  };
  global.fetch = async () => ok({ perBlock: [{ height: 99, transactions }] });
  assert.deepEqual(
    (await net.history(a)).map((r) => r[0]),
    ["Received", "Sent", "Reward"],
  );
  transactions = { transfers: Array(17).fill(row) };
  assert.equal((await net.history(a)).length, 15);
  for (const bad of [{}, null, { transfers: "oops" }, { transfers: [{}] }]) {
    transactions = bad;
    await assert.rejects(net.history(a));
  }
  global.fetch = async () => ok({ perBlock: [] });
  assert.deepEqual(await net.history(a), []);
  global.fetch = async () => missing();
  assert.deepEqual(await net.history(a), []);
  global.fetch = async () => Response.json({ code: 58, error: "not found" });
  await assert.rejects(net.history(a));
});
test("unregistered zero balance only", async () => {
  const zero = { address: null, accountId: null, balance: "0", balanceE8: 0 };
  let b = zero;
  global.fetch = async (url) => ok(url.endsWith("/head") ? head : b);
  assert.equal((await net.quote(a, false)).balance, 0n);
  for (b of [
    { ...zero, accountId: 5 },
    { ...zero, balance: "1", balanceE8: 100000000 },
    { ...zero, address: to },
    { ...zero, accountId: undefined },
  ])
    await assert.rejects(net.quote(a, false));
});
test("password input and WRT3 round trips", async () => {
  const html = fs.readFileSync("extension/wallet.html", "utf8");
  for (const id of ["pwd", "again"])
    assert.doesNotMatch(
      html.match(new RegExp('<input[^>]*id="' + id + '"[^>]*>'))[0],
      /maxlength/i,
    );
  for (const pw of [
    "p".repeat(255),
    "p".repeat(256),
    "p".repeat(257),
    "p".repeat(255) + "🔑",
  ])
    assert.deepEqual(await openVault(await seal(k, pw), pw), k);
});
test("matching pending transfer, disagreement and invalid zero height", async () => {
  const q = { ref: 96, pin, height: 99, balance: 200000000n, fee: 1000448n };
  const { tx, hash } = sign(k, to, 89000000n, q);
  const h = { hash, pin, ref: 96 };
  const t = {
    ...tx,
    type: "Transfer",
    fromAddress: a,
    toAddress: to,
    feeE8: 1000448,
    amountE8: 89000000,
    txHash: hash,
    confirmations: 0,
    blockHeight: 0,
  };
  let other = t;
  global.fetch = async (url) => {
    if (url.endsWith("/hash")) {
      assert.ok(url.endsWith("/96/hash"));
      return ok({ hash: pin });
    }
    return ok({ transaction: url.includes("wartnode.com") ? other : t });
  };
  assert.equal(await net.progress(a, h), 0);
  for (other of [
    { ...t, confirmations: 1 },
    { ...t, blockHeight: 98, confirmations: 2 },
    { ...t, toAddress: a },
  ])
    await assert.rejects(net.progress(a, h));
});
test("expired hold: fail closed on young, missing peer, offline, disagreement or late inclusion", async () => {
  const hold = { hash: head.hash, ref: 96, pin };
  let mode;
  global.fetch = async (url) => {
    const second = url.includes("wartnode.com");
    if (url.endsWith("/head")) {
      if (mode === "offline" && second) throw Error("offline");
      return ok({
        ...head,
        height: mode === "young" ? 8396 : 8397,
        pinHeight: 8384,
        hash: second && mode === "fork" ? pin : head.hash,
      });
    }
    if (url.includes("/lookup/"))
      return mode === "late" || (mode === "split" && second)
        ? ok({ transaction: {} })
        : missing();
    if (url.endsWith("/8384/hash")) return ok({ hash: pin });
    if (url.endsWith("/8397/hash")) return ok({ hash: head.hash });
    throw Error("unexpected " + url);
  };
  for (mode of ["young", "offline", "split", "fork", "late"])
    await assert.rejects(net.verifyExpiry(hold));
  mode = "expired";
  await net.verifyExpiry(hold);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  address,
  generate,
  seal,
  openVault,
  units,
  fmt,
  display,
  recipient,
  validate,
  hex,
  sign,
} from "../src/core.ts";
import { quote, progress } from "../src/network.ts";
const k = generate(),
  a = address(k),
  to = address(generate()),
  pin = "ab".repeat(32),
  pw = "passphrase 🔑";
test("WRT3 round trip, wrong password and tampering", async () => {
  const b = await seal(k, pw);
  assert.equal(b.length, 104);
  assert.deepEqual(await openVault(b, pw), k);
  await assert.rejects(openVault(b, "incorrect"));
  b[90] ^= 1;
  await assert.rejects(openVault(b, pw));
});
test("address checksum and exact amounts", () => {
  assert.throws(() =>
    recipient(a.slice(0, -1) + (a.endsWith("0") ? "1" : "0")),
  );
  assert.throws(() => address(new Uint8Array(32)));
  for (const x of ["1e-3", "-1", "1.000000009", "NaN", "1."])
    assert.throws(() => units(x));
  for (const n of [0n, 1n, 100000000n, 999999999999999999n])
    assert.equal(units(display(n)), n);
  assert.equal(fmt(1n), "0.00000001");
});
test("no overspend, no self-send, automatic fee cap", () => {
  const q = { fee: 30000000n, balance: 30000001n, pin, ref: 32 };
  validate(q, 1n);
  assert.throws(() => validate(q, 2n));
  assert.throws(() =>
    validate({ ...q, fee: 30000001n, balance: 50000000n }, 1n),
  );
  assert.throws(() => sign(k, a, 1n, q));
});
test("dual nodes require matching pins and balances, use lower confirmation count", async () => {
  let mode = "ok",
    tx = null;
  global.fetch = async (url) => {
    const { hostname, pathname: path } = new URL(url),
      b = hostname.startsWith("mainnet");
    let data;
    if (path === "/chain/head")
      data = {
        pinHash: b && mode === "fork" ? "cd".repeat(32) : pin,
        hash: pin,
        height: 99,
        pinHeight: 96,
        synced: true,
      };
    else if (path.endsWith("/balance"))
      data = {
        address: a,
        balance: "2",
        balanceE8: 200000000 + (mode === "bad" && b ? 1 : 0),
      };
    else if (path.endsWith("/minfee"))
      data = { "16bit": 20386, amount: "0.01000448", E8: 1000448 };
    else if (path.startsWith("/transaction/lookup/")) {
      if (mode === "missing" || (mode === "split" && b))
        return Response.json({ code: 57, error: "not found" });
      data = {
        transaction: {
          ...tx,
          blockHeight: mode === 0 ? 0 : tx.blockHeight,
          confirmations: mode === 0 ? 0 : b ? mode : 5,
        },
      };
    } else if (path.endsWith("/hash")) data = { hash: pin };
    else throw Error("Unexpected endpoint");
    return Response.json({ code: 0, data });
  };
  const q = await quote(a);
  assert.equal(q.fee, 1000448n);
  for (mode of ["fork", "bad"]) await assert.rejects(quote(a));
  const signed = sign(k, to, 89000000n, q),
    h = { hash: signed.hash, pin, ref: 96 };
  tx = {
    ...signed.tx,
    txHash: h.hash,
    type: "Transfer",
    fromAddress: a,
    toAddress: to,
    blockHeight: 98,
    feeE8: 1000448,
    amountE8: 89000000,
  };
  for (mode of [0, 1, 2]) assert.equal(await progress(a, h), mode);
  mode = "missing";
  assert.equal(await progress(a, h), -1);
  mode = "split";
  await assert.rejects(progress(a, h));
  mode = 2;
  tx.nonceId++;
  await assert.rejects(progress(a, h));
});

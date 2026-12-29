import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { address, generate, fmt } from "../src/core.ts";
const html = fs.readFileSync("extension/wallet.html", "utf8");
function element() {
  return {
    value: "",
    children: [],
    parentElement: {},
    classList: { toggle() {} },
    focus() {},
    setAttribute() {},
    removeAttribute() {},
    replaceChildren() {
      this.children = [];
    },
    append(e) {
      this.children.push(e);
    },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
      this.onclose?.();
    },
    getContext() {
      return { fillRect() {} };
    },
  };
}
const dom = Object.fromEntries(
  [...html.matchAll(/ id="([^"]+)"/g)].map((x) => [x[1], element()]),
);
const click = (id) => dom[id].onclick();
const wait = () => new Promise((r) => setTimeout(r, 15));
test("bundled UI: create, review, cancel, price change, timeout, hold, lock and unlock", async () => {
  const db = {};
  let fee = 20386,
    posts = 0,
    tx;
  global.window = { addEventListener() {} };
  global.document = {
    addEventListener() {},
    getElementById(id) {
      assert.ok(dom[id], id);
      return dom[id];
    },
    createElement: element,
  };
  global.chrome = {
    storage: {
      local: {
        get: async () => structuredClone(db),
        set: async (data) => Object.assign(db, structuredClone(data)),
        remove: async (key) => delete db[key],
      },
    },
  };
  Object.defineProperty(navigator, "locks", {
    value: { request: (n, o, cb) => cb({}) },
    configurable: true,
  });
  global.setInterval = () => 0;
  global.fetch = async (url, opt) => {
    let data;
    if (url.endsWith("/chain/head"))
      data = {
        height: 99,
        hash: "ab".repeat(32),
        pinHeight: 96,
        pinHash: "aa".repeat(32),
        synced: true,
      };
    else if (url.endsWith("/balance"))
      data = {
        address: dom.addr.textContent,
        balance: "2",
        balanceE8: 200000000,
      };
    else if (url.endsWith("/minfee")) {
      const f = ((1024 + (fee & 1023)) * 2 ** (fee >> 10)) / 1024;
      data = { amount: fmt(BigInt(f)), E8: f, "16bit": fee };
    } else if (url.endsWith("/add")) {
      posts++;
      tx = JSON.parse(opt.body);
      throw Error("Offline");
    } else if (url.includes("/lookup/"))
      return Response.json({ code: 57, error: "not found" });
    else throw Error("Unexpected URL");
    return Response.json({ code: 0, data });
  };
  await import("../extension/wallet.js");
  await wait();
  dom.choices.children[0].onclick();
  dom.pwd.value = dom.again.value = "test only 🔑";
  await click("go");
  await wait();
  assert.equal(dom.balance.textContent, "2", dom.notice.textContent);
  const a = dom.addr.textContent;
  assert.equal(db["vault:" + a].data.length, 208);
  await click("send");
  await wait();
  dom.to.value = address(generate());
  dom.amount.value = "1";
  await click("review");
  assert.ok(dom.confirm.open);
  assert.equal(dom.total.textContent, "1.01000448 WART");
  await click("back");
  assert.equal(posts, 0);
  await click("review");
  fee++;
  await click("approve");
  assert.equal(posts, 0);
  assert.match(dom.notice.textContent, /Fee changed/);
  await click("review");
  await Promise.all([click("approve"), click("approve")]);
  assert.equal(posts, 1, dom.notice.textContent);
  assert.equal(tx.signature65.length, 130);
  assert.ok(db["hold:" + a]);
  assert.match(dom.state.textContent, /unknown/);
  await click("review");
  assert.equal(dom.confirm.open, false);
  assert.equal(posts, 1);
  await click("lock");
  assert.equal(dom.addr.textContent, "");
  assert.equal(dom.wallet.hidden, true);
  dom.choices.children[0].onclick();
  dom.pwd.value = "test only 🔑";
  await click("go");
  await wait();
  assert.equal(dom.hash.textContent, db["hold:" + a].hash);
  assert.equal(posts, 1);
  assert.equal(dom.reviewExpiry.hidden, false);
  await click("reviewExpiry");
  assert.equal(dom.releasePanel.hidden, true);
  const previous = global.fetch;
  let late = false;
  global.fetch = async (url, opt) => {
    if (url.endsWith("/head"))
      return Response.json({
        code: 0,
        data: {
          height: 8397,
          hash: "ab".repeat(32),
          pinHeight: 8384,
          pinHash: "aa".repeat(32),
          synced: true,
        },
      });
    if (url.endsWith("/hash"))
      return Response.json({
        code: 0,
        data: { hash: (url.includes("/8397/") ? "ab" : "aa").repeat(32) },
      });
    if (late && url.includes("/lookup/"))
      return Response.json({ code: 0, data: { transaction: {} } });
    return previous(url, opt);
  };
  await click("reviewExpiry");
  assert.equal(dom.releasePanel.hidden, false);
  const id = "hold:" + a,
    saved = db[id];
  const clear = async (pw = "test only 🔑") => {
    dom.releasePassword.value = pw;
    await click("releaseHold");
  };
  await clear();
  assert.deepEqual(db[id], saved);
  dom.checkedHistory.checked = true;
  await clear("incorrect");
  assert.deepEqual(db[id], saved);
  late = true;
  await clear();
  assert.deepEqual(db[id], saved);
  late = false;
  db[id] = { ...saved, hash: "ff".repeat(32) };
  await clear();
  assert.ok(db[id]);
  db[id] = saved;
  await clear();
  assert.equal(db[id], undefined, dom.notice.textContent);
  assert.equal(dom.releasePanel.hidden, true);
  assert.equal(posts, 1);
  await click("lock");
});

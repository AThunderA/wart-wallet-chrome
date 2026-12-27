import {
  bytes,
  check,
  units,
  recipient,
  display,
  digest,
  hex,
  type Quote,
} from "./core.ts";
const nodes = [
  "https://warthognode.duckdns.org",
  "https://mainnet.wartnode.com",
];
export async function rpc(i: number, path: string, tx?: object) {
  const res = await fetch(nodes[i] + path, {
    method: tx ? "POST" : "GET",
    headers: tx ? { "Content-Type": "application/json" } : {},
    body: tx ? JSON.stringify(tx) : undefined,
    signal: AbortSignal.timeout(11000),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  check(res.ok && res.body, "Node unavailable");
  const stream = res.body.getReader(),
    decoder = new TextDecoder();
  let s = "",
    size = 0;
  for (;;) {
    const { value, done } = await stream.read();
    if (done) break;
    if ((size += value.length) > 2000000) {
      await stream.cancel();
      throw Error("Response too large");
    }
    s += decoder.decode(value, { stream: true });
  }
  const r = (JSON.parse as any)(
    s + decoder.decode(),
    (_k: string, v: any, ctx: any) =>
      typeof v === "number" &&
      !Number.isSafeInteger(v) &&
      ctx?.source &&
      /^\d+$/.test(ctx.source)
        ? BigInt(ctx.source)
        : v,
  );
  if (
    path.startsWith("/transaction/lookup/") &&
    r.code === 57 &&
    r.error === "not found"
  )
    return null;
  check(r.code === 0 && r.error == null && r.data, "Node rejected request");
  return r.data;
}
function uint(n: any) {
  check(
    Number.isInteger(n) && n >= 0 && n <= 4294967295,
    "Invalid node number",
  );
  return n as number;
}
function exact(n: any) {
  check(typeof n === "bigint" || Number.isSafeInteger(n), "Invalid precision");
  return BigInt(n);
}
async function both(fn: (i: number) => Promise<any>) {
  return Promise.all([fn(0), fn(1)]);
}
export async function quote(a: string, fees = true): Promise<Quote> {
  recipient(a);
  const [x, y] = await both(async (i) => {
    const [h, b, f] = await Promise.all([
      rpc(i, "/chain/head"),
      rpc(i, "/account/" + a + "/balance"),
      fees ? rpc(i, "/transaction/minfee") : null,
    ]);
    const height = uint(h.height),
      ref = uint(h.pinHeight);
    bytes(h.pinHash, 32);
    bytes(h.hash, 32);
    check(
      h.synced === true &&
        ref > 0 &&
        ref % 32 === 0 &&
        height >= ref &&
        height - ref <= 32,
      "Node not synced",
    );
    const balance = units(b.balance);
    check(
      b.address.toLowerCase() === a && balance === exact(b.balanceE8),
      "Balance mismatch",
    );
    let fee = 0n;
    if (fees) {
      const raw = uint(f["16bit"]);
      fee = units(f.amount);
      check(
        raw < 55296 &&
          fee > 0n &&
          fee === exact(f.E8) &&
          fee === (BigInt(1024 + (raw & 1023)) << BigInt(raw >> 10)) >> 10n,
        "Invalid network fee",
      );
    }
    return { balance, fee, height, ref, pin: h.pinHash, hash: h.hash };
  });
  check(
    x.balance === y.balance &&
      x.ref === y.ref &&
      x.pin === y.pin &&
      Math.abs(x.height - y.height) <= 2 &&
      (x.height !== y.height || x.hash === y.hash),
    "Nodes disagree. Try again later.",
  );
  return { ...x, fee: x.fee > y.fee ? x.fee : y.fee };
}
export type Hold = { hash: string; pin: string; ref: number };
async function block(h: number) {
  const [x, y] = await both((i) => rpc(i, "/chain/block/" + h + "/hash"));
  bytes(x.hash, 32);
  check(x.hash === y.hash, "Block mismatch");
  return x.hash;
}
export async function progress(a: string, hold: Hold) {
  bytes(hold.hash, 32);
  const pair = await both((i) => rpc(i, "/transaction/lookup/" + hold.hash));
  if (pair.every((v) => v === null)) return -1;
  let height = 0,
    count = 2;
  for (const r of pair) {
    const t = r?.transaction;
    check(
      t?.type === "Transfer" &&
        t.fromAddress.toLowerCase() === a &&
        t.txHash.toLowerCase() === hold.hash,
      "Awaiting both nodes",
    );
    const h = uint(t.blockHeight);
    check(
      (!height || h === height) &&
        t.pinHeight === hold.ref &&
        h > hold.ref &&
        h - hold.ref <= 8192,
    );
    height = h;
    const n = units(t.amount),
      f = units(t.fee);
    check(
      n === exact(t.amountE8) &&
        f === exact(t.feeE8) &&
        hex(digest(hold.pin, hold.ref, uint(t.nonceId), f, t.toAddress, n)) ===
          hold.hash,
    );
    count = Math.min(count, uint(t.confirmations));
  }
  check((await block(hold.ref)) === hold.pin);
  await block(height);
  return count;
}
export async function history(a: string) {
  recipient(a);
  const rows: string[][] = [];
  for (const b of (
    await rpc(0, "/account/" + a + "/history/9223372036854775807")
  ).perBlock) {
    for (const group of ["transfers", "rewards"])
      for (const t of b.body.transactions[group] ?? []) {
        const incoming = t.toAddress.toLowerCase() === a;
        if (!incoming && t.fromAddress?.toLowerCase() !== a) continue;
        bytes(t.txHash, 32);
        rows.push([
          group === "rewards" ? "Reward" : incoming ? "Received" : "Sent",
          display(units(t.amount)) + " WART",
          "Block " + uint(b.height),
          t.txHash,
        ]);
        if (rows.length === 15) return rows;
      }
  }
  return rows;
}

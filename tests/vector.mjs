import { readFileSync, writeFileSync } from "node:fs";
import { openVault, seal, sign, address, units } from "../src/core.ts";
import assert from "node:assert/strict";
const [file, p, a, to, pin, id, h, sig] = process.argv.slice(2);
const data = new Uint8Array(readFileSync(file));
const key = await openVault(data, p);
assert.equal(address(key), a);
const signed = sign(
  key,
  to,
  units("0.89"),
  { pin, ref: 5450368, fee: 1000448n, balance: 200000000n },
  Number(id),
);
assert.equal(signed.hash, h);
assert.equal(signed.tx.signature65, sig);
writeFileSync(file, await seal(key, p));
key.fill(0);

import { secp256k1 as curve } from "@noble/curves/secp256k1";
import { sha256 } from "@noble/hashes/sha256";
import { ripemd160 } from "@noble/hashes/ripemd160";
import { scryptAsync } from "@noble/hashes/scrypt";
import {
  concatBytes as join,
  bytesToHex as hex,
  hexToBytes,
  utf8ToBytes as utf,
  randomBytes,
} from "@noble/hashes/utils";
export { hex };
export function check(ok: unknown, msg = "Invalid data"): asserts ok {
  if (!ok) throw new Error(msg);
}
export function bytes(h: string, size: number) {
  check(
    typeof h === "string" && h.length === size * 2 && /^[a-f0-9]+$/i.test(h),
    "Invalid hex or length",
  );
  return hexToBytes(h);
}
export const generate = () => curve.utils.randomPrivateKey();
export function address(key: Uint8Array) {
  check(curve.utils.isValidPrivateKey(key), "Invalid private key");
  const body = ripemd160(sha256(curve.getPublicKey(key, true)));
  return hex(join(body, sha256(body).slice(0, 4)));
}
export function recipient(a: string) {
  const raw = bytes(a, 24),
    body = raw.slice(0, 20);
  check(
    hex(sha256(body).slice(0, 4)) === hex(raw.slice(20)),
    "Incorrect address checksum",
  );
  return body;
}
async function derive(password: string, salt: Uint8Array) {
  const input = utf(password);
  try {
    const secret = await scryptAsync(input, salt, {
      N: 65536,
      r: 8,
      p: 1,
      dkLen: 32,
      asyncTick: 12,
    });
    try {
      return await crypto.subtle.importKey(
        "raw",
        new Uint8Array(secret),
        "AES-GCM",
        false,
        ["encrypt", "decrypt"],
      );
    } finally {
      secret.fill(0);
    }
  } finally {
    input.fill(0);
  }
}
export async function seal(key: Uint8Array, pw: string) {
  check([...pw].length >= 8, "Use at least 8 characters");
  const a = address(key),
    salt = randomBytes(16),
    iv = randomBytes(12);
  const enc = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(iv),
      additionalData: new Uint8Array(utf(a)),
    },
    await derive(pw, salt),
    new Uint8Array(key),
  );
  return join(utf("WRT3"), bytes(a, 24), salt, iv, new Uint8Array(enc));
}
export async function openVault(data: Uint8Array, pw: string) {
  check(
    data.length === 104 && hex(data.slice(0, 4)) === "57525433",
    "Choose a WRT3 backup",
  );
  const a = hex(data.slice(4, 28));
  recipient(a);
  const aes = await derive(pw, data.slice(28, 44));
  const k = new Uint8Array(
    await crypto.subtle
      .decrypt(
        {
          name: "AES-GCM",
          iv: data.slice(44, 56),
          additionalData: new Uint8Array(utf(a)),
        },
        aes,
        data.slice(56),
      )
      .catch(() => {
        throw Error("Incorrect password or damaged backup");
      }),
  );
  try {
    check(address(k) === a, "Account mismatch");
    return k;
  } catch (e) {
    k.fill(0);
    throw e;
  }
}
export function units(s: string) {
  check(
    typeof s === "string" && /^\d{1,10}(\.\d{1,8})?$/.test(s),
    "Use up to 8 decimal places",
  );
  const [i, f = ""] = s.split(".");
  return BigInt(i + f.padEnd(8, "0"));
}
export function fmt(n: bigint) {
  check(n >= 0n);
  return String(n / 100000000n) + "." + String(n % 100000000n).padStart(8, "0");
}
export function display(n: bigint) {
  return fmt(n).replace(/0+$/, "").replace(/\.$/, "");
}
export type Quote = { pin: string; ref: number; balance: bigint; fee: bigint };
export function validate(q: Quote, n: bigint) {
  check(
    q.fee > 0n && q.fee <= 30000000n,
    "Automatic fee exceeds 0.3 WART or is invalid",
  );
  check(
    n > 0n && n + q.fee <= q.balance,
    "Check amount and available balance including fee",
  );
}
export function digest(
  pin: string,
  height: number,
  nonce: number,
  fee: bigint,
  to: string,
  n: bigint,
) {
  const v = new DataView(new ArrayBuffer(79)),
    b = new Uint8Array(v.buffer);
  b.set(bytes(pin, 32));
  v.setUint32(32, height);
  v.setUint32(36, nonce);
  v.setBigUint64(43, fee);
  b.set(recipient(to), 51);
  v.setBigUint64(71, n);
  return sha256(b);
}
export function sign(
  key: Uint8Array,
  to: string,
  n: bigint,
  q: Quote,
  nonce = crypto.getRandomValues(new Uint32Array(1))[0],
) {
  validate(q, n);
  check(address(key) !== to.toLowerCase(), "Choose another recipient");
  const d = digest(q.pin, q.ref, nonce, q.fee, to, n);
  const sig = curve.sign(d, key, { lowS: true, prehash: false });
  check(
    curve.verify(sig.toCompactRawBytes(), d, curve.getPublicKey(key), {
      prehash: false,
    }) && sig.recovery < 2,
    "Signature verification failed",
  );
  return {
    hash: hex(d),
    tx: {
      pinHeight: q.ref,
      nonceId: nonce,
      toAddr: to,
      amount: fmt(n),
      fee: fmt(q.fee),
      signature65: hex(sig.toCompactRawBytes()) + ("0" + sig.recovery),
    },
  };
}

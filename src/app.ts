import {
  address,
  bytes,
  check,
  display,
  generate,
  hex,
  openVault,
  recipient,
  seal,
  sign,
  units,
  validate,
  type Quote,
} from "./core.ts";
import {
  quote,
  progress,
  history,
  verifyExpiry,
  rpc,
  type Hold,
} from "./network.ts";
import qr from "./qrcode-generator.cjs";
declare const chrome: {
  storage: {
    local: {
      get: (key?: string) => Promise<Record<string, any>>;
      set: (data: Record<string, any>) => Promise<void>;
      remove: (key: string) => Promise<void>;
    };
  };
};
const db = chrome.storage.local;
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const show = (id: string, on = true) => (el(id).hidden = !on);
const text = (id: string, s: string) => (el(id).textContent = s);
const tell = (s = "") => text("notice", s);
const modal = el("confirm") as HTMLDialogElement;
type Vault = { name: string; data: string; minutes: number; saved: boolean };
type Session = {
  key: Uint8Array;
  a: string;
  v: Vault;
  until: number;
  release: () => void;
  q?: Quote;
  hold?: Hold;
  polling?: boolean;
  fetching?: boolean;
};
let current: Session | undefined,
  epoch = 0,
  mode = "",
  selected = "",
  panel = "",
  review: { to: string; n: bigint; fee: bigint } | undefined;
const val = (id: string) => input(id).value.trim();
const error = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again";
function action(id: string, fn: () => unknown) {
  const b = el(id) as HTMLButtonElement;
  b.onclick = async () => {
    const rev = epoch;
    b.disabled = true;
    tell();
    try {
      await fn();
    } catch (e) {
      if (rev === epoch) tell(error(e));
    } finally {
      b.disabled = false;
    }
  };
}
function valid(s: Session) {
  return current === s && Date.now() < s.until;
}
function session() {
  check(current && valid(current), "Unlock again");
  return current;
}
function reset() {
  for (const id of [
    "pwd",
    "again",
    "file",
    "verifyFile",
    "secret",
    "name",
    "to",
    "amount",
  ])
    input(id).value = "";
}
async function lock() {
  const s = current;
  current = undefined;
  epoch++;
  review = undefined;
  s?.key.fill(0);
  s?.release();
  modal.close();
  resetExpiry();
  reset();
  show("wallet", false);
  show("lock", false);
  show("gate");
  show("setup", false);
  show("choices");
  tell();
  for (const id of [
    "balance",
    "addr",
    "nickname",
    "rows",
    "hash",
    "target",
    "progress",
    "fee",
    "state",
    "total",
    "pay",
    "cost",
  ])
    text(id, "");
  const canvas = el("qr") as HTMLCanvasElement;
  canvas.width = 1;
  const rev = epoch,
    choices = el("choices");
  choices.replaceChildren();
  const all = await db.get();
  if (rev !== epoch) return;
  const add = (label: string, kind: string, a = "", hot = false) => {
    const b = document.createElement("button");
    b.textContent = label;
    if (hot) b.className = "primary";
    b.onclick = () => {
      mode = kind;
      selected = a;
      reset();
      tell();
      show("setup");
      show("choices", false);
      show("name", kind !== "Unlock");
      input("name").parentElement!.hidden = kind === "Unlock";
      show("filelabel", kind === "Restore");
      show("keylabel", kind === "Import key");
      show("againlabel", kind === "Create" || kind === "Import key");
      text(
        "hint",
        kind === "Restore"
          ? "Use the original WRT3 file password."
          : kind === "Unlock"
            ? a
            : "Choose at least 8 characters. Lost passwords cannot be reset.",
      );
      text("go", kind);
      (kind === "Unlock" ? input("pwd") : input("name")).focus();
    };
    choices.append(b);
  };
  for (const [id, v] of Object.entries(all))
    if (/^vault:[a-f0-9]{48}$/.test(id))
      add(
        v.name + "   ·   " + id.slice(6, 14) + "…" + id.slice(-8),
        "Unlock",
        id.slice(6),
      );
  add("＋  Create wallet", "Create", "", true);
  add("Restore .wartbackup", "Restore");
  add("Import private key", "Import key");
}
async function enter() {
  const rev = epoch,
    p = input("pwd").value,
    again = input("again").value,
    kind = mode,
    name = val("name") || "WART",
    chosen = selected,
    file = input("file").files?.[0],
    secret = val("secret");
  for (const id of ["pwd", "again", "secret"]) input(id).value = "";
  check(p, "Enter a password");
  tell("Opening local wallet…");
  let key: Uint8Array | undefined, v: Vault;
  try {
    if (kind === "Unlock" || kind === "Restore") {
      let data: Uint8Array;
      if (kind === "Restore") {
        check(file?.size === 104, "Select a 104-byte WRT3 backup");
        data = new Uint8Array(await file.arrayBuffer());
        v = { name, data: hex(data), minutes: 2, saved: true };
      } else {
        v = (await db.get("vault:" + chosen))["vault:" + chosen];
        data = bytes(v.data, 104);
      }
      key = await openVault(data, p);
    } else {
      check(p === again, "Passwords differ");
      key = kind === "Create" ? generate() : bytes(secret, 32);
      v = { name, data: hex(await seal(key, p)), minutes: 2, saved: false };
    }
    const a = address(key);
    check(!chosen || a === chosen, "Wrong account");
    const id = "vault:" + a;
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    await new Promise<void>((ok, no) => {
      navigator.locks
        .request(id, { ifAvailable: true }, async (l) => {
          if (!l) {
            no(Error("Lock this account in the other wallet tab first."));
            return;
          }
          ok();
          await held;
        })
        .catch(no);
    });
    try {
      const existing = await db.get();
      if (epoch !== rev) return;
      if (kind !== "Unlock") {
        check(!existing[id], "Already added. Unlock the existing account.");
        await db.set({ [id]: v });
      }
      if (epoch !== rev) return;
      const minutes = [2, 5, 15].includes(v.minutes) ? v.minutes : 2;
      v.minutes = minutes;
      const s: Session = {
        key,
        a,
        v,
        release,
        until: Date.now() + minutes * 60000,
        hold: existing["hold:" + a],
      };
      current = s;
      key = undefined;
      epoch++;
      reset();
      tell();
      show("gate", false);
      show("lock");
      show("wallet");
      show("pending", !!s.hold);
      text("nickname", v.name);
      text("addr", a);
      text("balance", "—");
      text("network", "Checking both nodes…");
      show("reminder", !v.saved);
      input("timeout").value = String(minutes);
      select("receive");
      renderQR(a);
      if (s.hold) {
        receipt(s, "Pending transfer");
        void poll(s);
      }
      void refresh(s);
    } finally {
      if (current?.release !== release) release();
    }
  } finally {
    key?.fill(0);
  }
}
function renderQR(a: string) {
  const code = qr(0, "M");
  code.addData(a);
  code.make();
  const c = el("qr") as HTMLCanvasElement,
    m = code.getModuleCount(),
    ctx = c.getContext("2d")!;
  c.width = c.height = (m + 8) * 6;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "black";
  for (let i = 0; i < m; i++)
    for (let j = 0; j < m; j++)
      if (code.isDark(i, j)) ctx.fillRect((j + 4) * 6, (i + 4) * 6, 6, 6);
}
function select(name: string) {
  panel = name;
  for (const id of ["receive", "send", "history", "manage"]) {
    el(id).classList.toggle("active", name === id);
    show(id + "Panel", name === id);
  }
}
async function refresh(s: Session) {
  if (s.fetching) return;
  s.fetching = true;
  try {
    const q = await quote(s.a);
    if (!valid(s)) return;
    s.q = q;
    text("balance", display(q.balance));
    text("network", "Two nodes agree · " + new Date().toLocaleTimeString());
    text("fee", "Network fee   " + display(q.fee) + " WART");
  } catch {
    if (valid(s)) {
      s.q = undefined;
      text("balance", "—");
      text("network", "Cannot verify both nodes. Refresh to retry.");
      text("fee", "Fee unavailable · sending paused");
      try {
        const q = await quote(s.a, false);
        if (valid(s)) text("balance", display(q.balance));
      } catch {}
    }
  } finally {
    s.fetching = false;
  }
}
async function activity() {
  const s = session();
  select("history");
  text("rows", "Loading…");
  try {
    const list = await history(s.a);
    if (!valid(s)) return;
    text("rows", list.length ? "" : "No recent transactions");
    for (const [kind, n, height, h] of list) {
      const row = document.createElement("article");
      row.textContent = kind + " · " + n + " · " + height;
      const hash = document.createElement("code");
      hash.textContent = h;
      row.append(hash);
      el("rows").append(row);
    }
  } catch {
    if (valid(s)) text("rows", "Activity unavailable. Try again.");
  }
}
function resetExpiry() {
  show("reviewExpiry", false);
  show("releasePanel", false);
  input("releasePassword").value = "";
  input("checkedHistory").checked = false;
}
function receipt(s: Session, title: string) {
  resetExpiry();
  show("pending");
  text("state", title);
  text("hash", s.hold!.hash);
  text("progress", "Waiting for both nodes · do not resend");
}
async function poll(s: Session) {
  const h = s.hold;
  if (!h || s.polling) return;
  s.polling = true;
  try {
    const count = await progress(s.a, h);
    if (!valid(s) || s.hold !== h) return;
    if (count < 0) show("reviewExpiry", el("releasePanel").hidden);
    else resetExpiry();
    if (count === 2) {
      await db.remove("hold:" + s.a);
      if (!valid(s)) return;
      s.hold = undefined;
      text("state", "Confirmed");
      void refresh(s);
    }
    text(
      "progress",
      count < 0
        ? "Not yet found · do not resend"
        : count + " / 2 confirmations",
    );
  } catch {
    if (valid(s)) {
      resetExpiry();
      text("progress", "Unverified · retrying. Do not resend.");
    }
  } finally {
    s.polling = false;
  }
}
async function reviewExpiry(clear: boolean) {
  const s = session(),
    h = s.hold,
    id = "hold:" + s.a;
  check(
    h && !s.polling && !document.hidden,
    "Wait for verification and try again",
  );
  s.polling = true;
  try {
    if (clear) {
      const password = input("releasePassword").value;
      input("releasePassword").value = "";
      check(
        !el("releasePanel").hidden &&
          input("checkedHistory").checked &&
          password,
        "Check history independently and enter your password.",
      );
      const key = await openVault(bytes(s.v.data, 104), password);
      try {
        check(address(key) === s.a);
      } finally {
        key.fill(0);
      }
    }
    check(valid(s) && s.hold === h && !document.hidden);
    await verifyExpiry(h);
    const saved = (await db.get(id))[id];
    check(
      valid(s) &&
        !document.hidden &&
        s.hold === h &&
        saved?.hash === h.hash &&
        saved.pin === h.pin &&
        saved.ref === h.ref,
      "Pending record changed. Lock and reopen.",
    );
    if (!clear) {
      resetExpiry();
      show("releasePanel");
      return;
    }
    check(input("checkedHistory").checked && !el("releasePanel").hidden);
    await db.remove(id);
    if (!valid(s)) return;
    s.hold = undefined;
    resetExpiry();
    text("state", "Expired local hold cleared");
    text("progress", "No payment was sent or cancelled.");
    void refresh(s);
  } finally {
    s.polling = false;
  }
}
action("reviewExpiry", () => reviewExpiry(false));
action("releaseHold", () => reviewExpiry(true));
action("keepHold", () => {
  resetExpiry();
  void poll(session());
});
function prepare() {
  const s = session();
  check(!s.hold, "Resolve the pending transfer first.");
  const q = s.q;
  check(q, "Wait for a verified fee, then retry");
  const to = val("to").toLowerCase(),
    n = units(val("amount"));
  recipient(to);
  check(to !== s.a, "Cannot send to yourself");
  validate(q, n);
  review = { to, n, fee: q.fee };
  text("target", to);
  text("pay", display(n) + " WART");
  text("cost", display(q.fee) + " WART");
  text("total", display(n + q.fee) + " WART");
  modal.showModal();
  el("back").focus();
}
let sending = false;
async function submit() {
  if (sending) return;
  sending = true;
  el("review").setAttribute("disabled", "");
  try {
    await submitOnce();
  } finally {
    sending = false;
    el("review").removeAttribute("disabled");
  }
}
async function submitOnce() {
  const s = session(),
    approved = review;
  check(approved && modal.open && !s.hold);
  review = undefined;
  modal.close();
  tell("Rechecking both nodes…");
  const q = await quote(s.a);
  check(valid(s) && !document.hidden, "Wallet no longer active. Nothing sent.");
  if (q.fee !== approved.fee) {
    s.q = q;
    text("fee", "Updated fee · " + display(q.fee) + " WART");
    throw Error("Fee changed. Review the new total. Nothing sent.");
  }
  const id = "hold:" + s.a;
  check(!(await db.get(id))[id] && valid(s) && !s.hold, "Payment paused");
  const { hash, tx } = sign(s.key, approved.to, approved.n, q);
  const h = { hash, ref: q.ref, pin: q.pin };
  s.hold = h;
  try {
    await db.set({ [id]: h });
  } catch {
    throw Error(
      "Cannot save the pending record. Nothing sent. Lock and reopen.",
    );
  }
  if (!valid(s) || document.hidden) {
    await db.remove(id);
    s.hold = undefined;
    if (valid(s)) tell("Stopped before submission. Review again.");
    return;
  }
  receipt(s, "Submitting");
  input("amount").value = "";
  input("to").value = "";
  tell();
  try {
    const r = await rpc(0, "/transaction/add", tx);
    check(r.txHash.toLowerCase() === hash);
    if (valid(s) && s.hold === h)
      text("state", "Submitted · " + display(approved.n) + " WART");
  } catch {
    if (valid(s) && s.hold === h)
      text("state", "Result unknown · do not resend");
  }
  if (valid(s)) void poll(s);
}
for (const id of ["cancel", "lock", "switch"]) action(id, lock);
action("go", enter);
action("verify", async () => {
  const s = session(),
    file = input("verifyFile").files?.[0];
  check(file?.size === 104, "Select your exported .wartbackup file.");
  const data = new Uint8Array(await file.arrayBuffer());
  check(
    valid(s) && hex(data) === s.v.data,
    "This file does not match the current encrypted wallet.",
  );
  s.v.saved = true;
  await db.set({ ["vault:" + s.a]: s.v });
  if (valid(s)) {
    show("reminder", false);
    tell("Backup matches this account. Keep the password separately.");
  }
});
action("send", () => {
  select("send");
  void refresh(session());
});
action("receive", () => select("receive"));
action("manage", () => select("manage"));
action("history", activity);
action("refresh", () => refresh(session()));
action("max", () => {
  const q = session().q;
  check(q && q.balance > q.fee, "Balance or fee unavailable");
  input("amount").value = display(q.balance - q.fee);
});
action("review", prepare);
action("approve", submit);
action("back", () => modal.close());
modal.onclose = () => {
  review = undefined;
};
for (const [id, field] of [
  ["copy", "addr"],
  ["copyhash", "hash"],
])
  action(id, async () => {
    const s = session();
    await navigator.clipboard.writeText(el(field).textContent!);
    if (valid(s)) tell("Copied");
  });
action("backup", async () => {
  const s = session(),
    url = URL.createObjectURL(new Blob([new Uint8Array(bytes(s.v.data, 104))]));
  const a = document.createElement("a");
  a.href = url;
  a.download = s.a + ".wartbackup";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  tell("Check the downloaded file and keep the password separately.");
});
input("timeout").onchange = async () => {
  const s = session(),
    n = Number(val("timeout"));
  check([2, 5, 15].includes(n));
  s.v.minutes = n;
  s.until = Date.now() + n * 60000;
  try {
    await db.set({ ["vault:" + s.a]: s.v });
  } catch {
    if (valid(s)) tell("Could not save timer");
  }
};
for (const event of ["pointerdown", "keydown", "wheel"])
  document.addEventListener(
    event,
    (e) => {
      if (current && !valid(current)) {
        void lock();
        return;
      }
      if (current && e.isTrusted)
        current.until = Date.now() + current.v.minutes * 60000;
    },
    { capture: true, passive: true },
  );
document.addEventListener("visibilitychange", () => {
  if (current && !valid(current)) void lock();
});
window.addEventListener("pagehide", () => void lock());
setInterval(() => {
  if (current && !valid(current)) void lock();
}, 1000);
setInterval(() => {
  if (current && valid(current) && !document.hidden) void poll(current);
}, 15000);
setInterval(() => {
  if (current && valid(current) && !document.hidden && !modal.open)
    void refresh(current);
}, 30000);
void lock();

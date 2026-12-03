// End-to-end API check against `npm run dev` (default http://localhost:8787). Run: node test.mjs
import assert from "node:assert/strict";
const BASE = process.env.BASE || "http://localhost:8787";

function client() {
  let ck = "";
  return async (method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(ck ? { cookie: ck } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) ck = sc.split(";")[0];
    return { status: r.status, data: await r.json() };
  };
}
const u = "t" + Date.now(), pw = crypto.randomUUID();
const adminPw = process.env.ADMIN_PW || pw; // set ADMIN_PW if the admin account already exists in this DB
const a = client(), b = client(), admin = client();

assert.equal((await a("GET", "/api/devices")).status, 401, "needs login");
assert.equal((await a("POST", "/api/register", { username: u, password: "short" })).status, 400, "weak password rejected");
assert.equal((await a("POST", "/api/register", { username: u, password: pw })).status, 200);
assert.equal((await b("POST", "/api/register", { username: u, password: pw })).status, 409, "duplicate username");
assert.equal((await b("POST", "/api/login", { username: u, password: "wrongwrong" })).status, 401);

const bind = await a("POST", "/api/devices", { ble_id: "BLE-XYZ", name: "客厅一体机" });
assert.equal(bind.status, 200); const id = bind.data.device.id;
assert.equal((await a("POST", `/api/devices/${id}/commands`, { cmd: "acOff" })).status, 409, "offline lock: no data yet");
assert.equal((await a("POST", "/api/devices", { ble_id: "BLE-XYZ" })).data.device.id, id, "bind is idempotent");

const now = Date.now();
const samples = Array.from({ length: 10 }, (_, i) => ({ ts: now - (9 - i) * 60000, soc: 70 + i, temp: 30.5, ac_in: 0, pv_in: 400, ac_out: 250, usb_out: 20, ac_state: 1, usb_state: 1 }));
const up = await a("POST", `/api/devices/${id}/telemetry`, { samples });
assert.equal(up.data.stored, 10);
const list = await a("GET", "/api/devices");
assert.equal(JSON.parse(list.data.devices[0].last_json).soc, 79, "latest snapshot saved");
const hist = await a("GET", `/api/devices/${id}/history?hours=1`);
assert.ok(hist.data.points.length >= 1 && hist.data.points.at(-1).soc >= 70, "history returns points");

// other user cannot see / control this device
await b("POST", "/api/register", { username: u + "b", password: pw });
assert.equal((await b("GET", `/api/devices/${id}/history`)).status, 404, "isolation: history");
assert.equal((await b("POST", `/api/devices/${id}/commands`, { cmd: "acOff" })).status, 404, "isolation: command");

// remote command round trip
assert.equal((await a("POST", `/api/devices/${id}/commands`, { cmd: "rm -rf" })).status, 400);
const c = await a("POST", `/api/devices/${id}/commands`, { cmd: "acOff" });
const pend = await a("GET", `/api/devices/${id}/commands`);
assert.deepEqual(pend.data.commands.map(x => x.cmd), ["acOff"]);
assert.equal((await a("GET", `/api/commands/${c.data.id}`)).data.status, "pending");
assert.equal((await a("POST", `/api/commands/${c.data.id}/done`, { result: "ok" })).status, 400, "result must be applied/failed");
await a("POST", `/api/commands/${c.data.id}/done`, { result: "failed" });
assert.equal((await a("GET", `/api/commands/${c.data.id}`)).data.status, "failed", "readback result stored");
assert.equal((await b("GET", `/api/commands/${c.data.id}`)).status, 404, "isolation: command status");
assert.equal((await a("GET", `/api/devices/${id}/commands`)).data.commands.length, 0, "done removes from queue");

// admin
assert.equal((await a("GET", "/api/admin/devices")).status, 403, "non-admin blocked");
assert.equal((await b("POST", "/api/register", { username: "admin", password: pw })).status, 403, "admin name reserved without setup key");
let r = await fetch(BASE + "/api/register", { method: "POST", headers: { "content-type": "application/json", "x-setup-key": process.env.ADMIN_SETUP_KEY || "local-dev-key" },
  body: JSON.stringify({ username: "admin", password: adminPw }) });
r = await admin("POST", "/api/login", { username: "admin", password: adminPw });
assert.equal(r.status, 200, "admin login");
const all = await admin("GET", "/api/admin/devices");
assert.equal(all.status, 200); assert.ok(all.data.devices.some(d => d.id === id && d.owner === u));
assert.ok((await admin("GET", "/api/admin/stats")).data.devices >= 1);

assert.equal((await a("POST", "/api/devices", {}, )).status, 400);
assert.equal((await fetch(BASE + "/api/devices", { headers: { origin: "https://evil.example" } })).status, 403, "cross-site blocked");
await a("POST", "/api/logout"); assert.equal((await a("GET", "/api/me")).status, 401, "logout works");
console.log("ALL API TESTS PASSED");

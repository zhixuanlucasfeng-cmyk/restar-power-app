// 一体机 cloud backend: accounts, devices, telemetry history, remote-command queue, admin overview.
// Cloudflare Worker + D1. Static app in ./web is served by the ASSETS binding.

const enc = new TextEncoder();
const hex = b => Array.from(new Uint8Array(b), v => v.toString(16).padStart(2, "0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
const fail = (status, message) => { throw Object.assign(new Error(message), { status }) };
const q = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);

const DAY = 86400000, SESSION_MS = 30 * DAY, RETENTION_DAYS = 90;
const FIELDS = ["soc", "temp", "ac_in", "pv_in", "ac_out", "usb_out", "ac_state", "usb_state"];
const CMDS = ["acOn", "acOff", "usbOn", "usbOff"];
const CLAIM_MS = 60000; // a gateway that claims a command and dies leaves it claimable again after this

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" }, key, 256));
}
function equal(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let n = 0; for (let i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i); return n === 0;
}
async function body(req) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) fail(415, "需要 JSON 请求");
  const text = await req.text();
  if (text.length > 200000) fail(413, "内容过大");
  try { const b = JSON.parse(text); if (!b || typeof b !== "object" || Array.isArray(b)) throw 0; return b } catch { fail(400, "无效 JSON") }
}
async function limit(env, key, max) {
  const now = Date.now(), win = Math.floor(now / 900000);
  const row = await q(env, "INSERT INTO attempts(key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count",
    await digest(key + ":" + win), now + 900000).first();
  if (row.count > max) fail(429, "尝试次数过多，请 15 分钟后再试");
}
const cookie = (token, req, age = SESSION_MS / 1000) =>
  `pw_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`;
const tokenOf = req => req.headers.get("authorization")?.replace(/^Bearer /, "") || req.headers.get("cookie")?.match(/(?:^|;\s*)pw_session=([^;]+)/)?.[1] || "";

async function current(req, env) {
  const t = tokenOf(req); if (!t) fail(401, "请先登录");
  const u = await q(env, "SELECT users.id, users.username, users.is_admin FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.hash=? AND sessions.expires>?",
    await digest(t), Date.now()).first();
  if (!u) fail(401, "登录已过期，请重新登录");
  // admin is a flag stored when the account was created with ADMIN_SETUP_KEY; adding a name to ADMIN_USERNAMES later grants nothing
  u.admin = !!u.is_admin; delete u.is_admin;
  return u;
}
const adminNames = env => (env.ADMIN_USERNAMES || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
async function startSession(req, env, user) {
  const t = random();
  await q(env, "INSERT INTO sessions(hash,user_id,expires) VALUES (?,?,?)", await digest(t), user.id, Date.now() + SESSION_MS).run();
  return json({ user: { id: user.id, username: user.username } }, 200, { "Set-Cookie": cookie(t, req) });
}
async function ownDevice(env, user, id) {
  const d = await q(env, "SELECT * FROM devices WHERE id=?", id).first();
  if (!d || (d.owner_id !== user.id && !user.admin)) fail(404, "设备不存在");
  return d;
}
const num = v => (typeof v === "number" && Number.isFinite(v)) ? v : null;
const cleanName = s => String(s || "").trim().slice(0, 40) || "我的设备";

async function api(req, env, url) {
  const path = url.pathname, m = req.method;
  const origin = req.headers.get("origin");
  if ((origin && origin !== url.origin) || req.headers.get("sec-fetch-site") === "cross-site") fail(403, "不允许跨站请求");
  if (path === "/api/health") return json({ ok: true });

  // ---- auth ----
  if (m === "POST" && (path === "/api/register" || path === "/api/login")) {
    const b = await body(req), username = String(b.username || "").trim().toLowerCase();
    await limit(env, "ip:" + (req.headers.get("cf-connecting-ip") || "local"), 100);
    await limit(env, path + ":" + username, 10);
    if (!/^[a-z0-9_\-@.]{3,40}$/.test(username)) fail(400, "用户名需为 3–40 位字母、数字或 _-@.");
    if (typeof b.password !== "string" || b.password.length < 8 || b.password.length > 128) fail(400, "密码需为 8–128 个字符");
    if (path === "/api/register") {
      if (env.REGISTRATION === "closed") fail(403, "暂未开放注册");
      // admin usernames can only be claimed with the ADMIN_SETUP_KEY secret, so nobody else can grab "admin" first
      if (adminNames(env).includes(username) && !(env.ADMIN_SETUP_KEY && equal(await digest(req.headers.get("x-setup-key") || ""), await digest(env.ADMIN_SETUP_KEY))))
        fail(403, "该用户名保留 Reserved username");
      const id = crypto.randomUUID(), salt = random(), hash = await passwordHash(b.password, salt);
      // a reserved name only gets here with a valid setup key, so it is the only way to become admin
      const ok = await q(env, "INSERT OR IGNORE INTO users(id,username,password_hash,salt,created,is_admin) VALUES (?,?,?,?,?,?) RETURNING id",
        id, username, hash, salt, Date.now(), +adminNames(env).includes(username)).first();
      if (!ok) fail(409, "用户名已被使用");
      return startSession(req, env, { id, username });
    }
    const u = await q(env, "SELECT * FROM users WHERE username=?", username).first();
    if (!u || !equal(await passwordHash(b.password, u.salt), u.password_hash)) fail(401, "用户名或密码错误");
    return startSession(req, env, u);
  }
  if (m === "POST" && path === "/api/logout") {
    await q(env, "DELETE FROM sessions WHERE hash=?", await digest(tokenOf(req))).run();
    return json({ ok: true }, 200, { "Set-Cookie": cookie("", req, 0) });
  }

  const user = await current(req, env);
  if (m === "GET" && path === "/api/me") return json({ user });

  // ---- devices ----
  if (path === "/api/devices") {
    if (m === "GET") return json({ devices: (await q(env,
      "SELECT id,ble_id,name,created,last_seen,last_json FROM devices WHERE owner_id=? ORDER BY last_seen DESC NULLS LAST", user.id).all()).results });
    if (m === "POST") { // bind (idempotent): phone calls this every time it connects over Bluetooth
      const b = await body(req), ble = String(b.ble_id || "").trim().slice(0, 128);
      if (!ble) fail(400, "缺少设备 ID");
      const count = await q(env, "SELECT COUNT(*) n FROM devices WHERE owner_id=?", user.id).first();
      if (count.n >= 50) fail(400, "设备数量已达上限");
      await q(env, "INSERT INTO devices(id,owner_id,ble_id,name,created) VALUES (?,?,?,?,?) ON CONFLICT(owner_id,ble_id) DO NOTHING",
        crypto.randomUUID(), user.id, ble, cleanName(b.name), Date.now()).run();
      return json({ device: await q(env, "SELECT id,ble_id,name,created,last_seen,last_json FROM devices WHERE owner_id=? AND ble_id=?", user.id, ble).first() });
    }
  }
  let r;
  if ((r = path.match(/^\/api\/devices\/([\w-]{36})$/))) {
    const d = await ownDevice(env, user, r[1]);
    if (m === "PATCH") { const b = await body(req); await q(env, "UPDATE devices SET name=? WHERE id=?", cleanName(b.name), d.id).run(); return json({ ok: true }) }
    if (m === "DELETE") { await q(env, "DELETE FROM devices WHERE id=?", d.id).run(); return json({ ok: true }) }
    if (m === "GET") return json({ device: d });
  }
  if ((r = path.match(/^\/api\/devices\/([\w-]{36})\/telemetry$/)) && m === "POST") {
    const d = await ownDevice(env, user, r[1]), b = await body(req);
    await limit(env, "telemetry:" + d.id, 10); // the gateway uploads every 5 min; 10 per 15 min leaves room for catch-up
    const now = Date.now(), valid = (Array.isArray(b.samples) ? b.samples : []).slice(0, 500)
      .filter(s => s && Number.isInteger(s.ts) && s.ts > now - 7 * DAY && s.ts < now + 60000);
    // one row per device per minute (latest sample wins), so row growth is bounded at 1440 per device per day however fast a client sends
    const samples = [...new Map(valid.sort((x, y) => x.ts - y.ts).map(s => [Math.floor(s.ts / 60000) * 60000, { ...s, ts: Math.floor(s.ts / 60000) * 60000 }])).values()];
    if (!samples.length) fail(400, "没有有效数据");
    const stmts = samples.map(s => q(env,
      `INSERT OR IGNORE INTO telemetry(device_id,ts,${FIELDS.join(",")}) VALUES (?,?,${FIELDS.map(() => "?").join(",")})`,
      d.id, s.ts, ...FIELDS.map(f => num(s[f]))));
    const latest = samples.reduce((a, s) => s.ts > a.ts ? s : a);
    const snap = Object.fromEntries(["ts", ...FIELDS].map(f => [f, num(latest[f])]));
    stmts.push(q(env, "UPDATE devices SET last_seen=MAX(COALESCE(last_seen,0),?), last_json=CASE WHEN ?>=COALESCE(last_seen,0) THEN ? ELSE last_json END WHERE id=?",
      latest.ts, latest.ts, JSON.stringify(snap), d.id));
    await env.DB.batch(stmts);
    return json({ ok: true, stored: samples.length });
  }
  if ((r = path.match(/^\/api\/devices\/([\w-]{36})\/history$/)) && m === "GET") {
    const d = await ownDevice(env, user, r[1]);
    const hours = Math.min(24 * RETENTION_DAYS, Math.max(1, +url.searchParams.get("hours") || 24));
    const bucket = Math.max(60000, Math.floor(hours * 3600000 / 300)); // ≤ ~300 points for the chart
    const rows = (await q(env, `SELECT (ts/?)*? AS t, ${FIELDS.map(f => `ROUND(AVG(${f}),1) ${f}`).join(",")}
      FROM telemetry WHERE device_id=? AND ts>=? GROUP BY ts/? ORDER BY t`, bucket, bucket, d.id, Date.now() - hours * 3600000, bucket).all()).results;
    return json({ bucket, points: rows });
  }
  if ((r = path.match(/^\/api\/devices\/([\w-]{36})\/commands$/))) {
    const d = await ownDevice(env, user, r[1]);
    if (m === "POST") {
      const b = await body(req); if (!CMDS.includes(b.cmd)) fail(400, "未知指令");
      // offline lock: no gateway upload in 10 min means nobody would run it
      if (!d.last_seen || Date.now() - d.last_seen > 600000) fail(409, "设备离线，无法远程控制 Device offline");
      const id = crypto.randomUUID(), now = Date.now();
      // at most one remote command per unit every 5 s, so a script or stolen session cannot cycle the relays
      const lastCmd = await q(env, "SELECT MAX(created) t FROM commands WHERE device_id=?", d.id).first();
      if (lastCmd.t && now - lastCmd.t < 5000) fail(429, "操作太频繁，请稍后再试 Too many commands");
      await q(env, "UPDATE commands SET done=-1 WHERE device_id=? AND done IS NULL AND created<?", d.id, now - 600000).run(); // expire stale
      // collapse: only the latest wish per output (ac / usb) stays pending; commands a gateway already claimed are left alone
      await q(env, "UPDATE commands SET done=?, result='superseded' WHERE device_id=? AND done IS NULL AND claimed IS NULL AND cmd LIKE ?",
        now, d.id, b.cmd.replace(/On|Off/, "") + "%").run();
      await q(env, "INSERT INTO commands(id,device_id,cmd,created) VALUES (?,?,?,?)", id, d.id, b.cmd, now).run();
      return json({ id });
    }
    if (m === "GET") return json({ commands: (await q(env,
      "SELECT id,cmd,created FROM commands WHERE device_id=? AND done IS NULL AND created>? AND (claimed IS NULL OR claimed<?) ORDER BY created",
      d.id, Date.now() - 600000, Date.now() - CLAIM_MS).all()).results });
  }
  if ((r = path.match(/^\/api\/commands\/([\w-]{36})(\/done|\/claim)?$/))) {
    const c = await q(env, "SELECT * FROM commands WHERE id=?", r[1]).first(); if (!c) fail(404, "指令不存在");
    await ownDevice(env, user, c.device_id);
    if (r[2] === "/claim" && m === "POST") { // atomic: of several callers, exactly one gets the row back
      const won = await q(env, "UPDATE commands SET claimed=? WHERE id=? AND done IS NULL AND created>? AND (claimed IS NULL OR claimed<?) RETURNING id",
        Date.now(), c.id, Date.now() - 600000, Date.now() - CLAIM_MS).first();
      if (!won) fail(409, "指令已被领取或已结束");
      return json({ ok: true });
    }
    if (r[2] === "/done" && m === "POST") {
      const b = await body(req); if (!["applied", "failed"].includes(b.result)) fail(400, "result 必须是 applied 或 failed");
      await q(env, "UPDATE commands SET done=?, result=? WHERE id=? AND done IS NULL", Date.now(), b.result, r[1]).run();
      return json({ ok: true });
    }
    if (!r[2] && m === "GET") return json({ id: c.id, cmd: c.cmd, status: c.result
      || (c.done === -1 || (c.done == null && Date.now() - c.created > 600000) ? "expired" : "pending") });
  }

  // ---- admin (accounts created with the setup key, stored as users.is_admin) ----
  if (path.startsWith("/api/admin/")) {
    if (!user.admin) fail(403, "需要管理员权限");
    if (m === "GET" && path === "/api/admin/devices") return json({ devices: (await q(env,
      `SELECT devices.id, devices.name, devices.ble_id, devices.created, devices.last_seen, devices.last_json, users.username owner
       FROM devices JOIN users ON users.id=devices.owner_id ORDER BY devices.last_seen DESC NULLS LAST LIMIT 2000`).all()).results });
    if (m === "GET" && path === "/api/admin/stats") {
      const now = Date.now();
      return json(await q(env, `SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM devices) devices,
        (SELECT COUNT(*) FROM devices WHERE last_seen>?) online_24h, (SELECT COUNT(*) FROM telemetry WHERE ts>?) samples_24h`, now - DAY, now - DAY).first());
    }
  }
  fail(404, "接口不存在");
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try { return await api(req, env, url) }
    catch (e) { if (!e.status) console.error(e); return json({ error: e.status ? e.message : "服务器错误" }, e.status || 500) }
  },
  async scheduled(_ev, env) { // daily cleanup
    const now = Date.now();
    await env.DB.batch([
      q(env, "DELETE FROM telemetry WHERE ts<?", now - RETENTION_DAYS * DAY),
      q(env, "DELETE FROM sessions WHERE expires<?", now),
      q(env, "DELETE FROM attempts WHERE expires<?", now),
      q(env, "DELETE FROM commands WHERE created<?", now - 7 * DAY)]);
  }
};

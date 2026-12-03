PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL,
  created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);

-- one row per physical unit per owner; ble_id = Web Bluetooth device id or serial
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ble_id TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL,
  last_seen INTEGER, last_json TEXT,
  UNIQUE(owner_id, ble_id));

CREATE TABLE IF NOT EXISTS telemetry (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE, ts INTEGER NOT NULL,
  soc REAL, temp REAL, ac_in REAL, pv_in REAL, ac_out REAL, usb_out REAL, ac_state INTEGER, usb_state INTEGER,
  PRIMARY KEY(device_id, ts)) WITHOUT ROWID;

-- remote control queue: the phone that is near the unit (gateway) picks these up and sends them over Bluetooth
CREATE TABLE IF NOT EXISTS commands (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  cmd TEXT NOT NULL, created INTEGER NOT NULL, done INTEGER,
  result TEXT); -- 'applied' only when the gateway re-read the unit and the state matched, else 'failed'
-- existing databases: ALTER TABLE commands ADD COLUMN result TEXT;
CREATE INDEX IF NOT EXISTS command_pending ON commands(device_id, done);

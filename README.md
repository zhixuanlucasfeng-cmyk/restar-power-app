# 一体机 App + 云端后台

- `web/index.html`: phone app (Android Chrome Web Bluetooth). Live data, demo, remote view, history, protocol sniffer.
- `web/admin.html`: fleet overview for admin accounts (created once with `ADMIN_SETUP_KEY`; stored as `users.is_admin`).
- `worker.js` + `schema.sql`: Cloudflare Worker + D1 (accounts, devices, telemetry, remote-command queue). Daily cron keeps 90 days.

## How data flows
Phone near the unit connects over Bluetooth, then (if logged in) binds the unit to the account,
samples every 60 s, uploads every 5 min (queued offline in localStorage), and runs queued remote commands every 15 s.
Any other phone logged into the same account sees the latest snapshot + history and can queue on/off commands.

## Local
    npm i && npm run db:local
    echo 'ADMIN_SETUP_KEY=local-dev-key' > .dev.vars
    npm run dev          # http://localhost:8787
    npm test             # end-to-end API check (needs dev running)

## Deploy
    npx wrangler login
    npx wrangler d1 create yitiji-power          # paste database_id into wrangler.jsonc
    npm run db:remote
    npx wrangler secret put ADMIN_SETUP_KEY      # long random string
    npm run deploy
    # create the admin account once:
    curl -X POST https://<your-worker>/api/register -H 'content-type: application/json' \
      -H 'x-setup-key: <ADMIN_SETUP_KEY>' -d '{"username":"admin","password":"<strong password>"}'
`ADMIN_USERNAMES` in wrangler.jsonc only lists names reserved for the setup-key flow; adding a name later does not make an existing user admin. To add an admin, register it with the setup key (or set `users.is_admin` by hand). Set `REGISTRATION` to `closed` to stop sign-ups.

## Public demo link (GitHub Pages, no backend → auto demo)
    git subtree push --prefix web origin gh-pages   # update https://zhixuanlucasfeng-cmyk.github.io/restar-power-app/

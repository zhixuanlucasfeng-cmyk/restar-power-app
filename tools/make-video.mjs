// Records a vertical 1080x1920 promo video of the real app in device frames.
// Needs `npm run dev` running with seeded demo data. Usage: DEMO_PW=... ADMIN_PW=... node tools/make-video.mjs <out-dir>
import { chromium } from "/Users/lucasfeng/Developer/airi/node_modules/playwright/index.mjs";
import { execFileSync } from "node:child_process";
import { readdirSync, renameSync } from "node:fs";

const BASE = "http://localhost:8787", OUT = process.argv[2] || ".";
const exe = "/Users/lucasfeng/Library/Caches/ms-playwright/chromium-1247/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";

const STAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{margin:0;width:1080px;height:1920px;overflow:hidden;font-family:"PingFang SC","Hiragino Sans GB",sans-serif;
  background:radial-gradient(1200px 900px at 50% 30%,#2b3a6b,#0d1226);color:#fff}
#t{position:absolute;top:110px;left:0;right:0;text-align:center;font-size:76px;font-weight:700;letter-spacing:2px;transition:opacity .4s}
#s{position:absolute;top:220px;left:60px;right:60px;text-align:center;font-size:40px;color:#b9c6ff;line-height:1.45;transition:opacity .4s}
#wrap{position:absolute;left:50%;top:360px;transform:translateX(-50%);transition:opacity .4s}
.frame{background:#0a0a0a;padding:18px;box-shadow:0 30px 80px rgba(0,0,0,.6);overflow:hidden}
.phone{border-radius:64px}.tablet{border-radius:40px}.laptop{border-radius:22px 22px 6px 6px}
.base{height:26px;background:linear-gradient(#cfd3dc,#8d93a1);border-radius:0 0 26px 26px;margin:0 -60px}
iframe{border:0;transform-origin:top left;display:block;background:#eef0fb}
.inner{overflow:hidden;border-radius:46px}.tablet .inner{border-radius:24px}.laptop .inner{border-radius:8px}
#hero{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;text-align:center;transition:opacity .5s}
#hero img{width:260px;border-radius:58px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
#hero h1{font-size:92px;margin:0}#hero p{font-size:46px;margin:0;color:#b9c6ff;line-height:1.5}
.big{font-size:120px!important;color:#ffd166!important;font-weight:800}
</style></head><body>
<div id="hero"></div><div id="t"></div><div id="s"></div><div id="wrap"></div>
<script>
const sleep = ms => new Promise(r => setTimeout(r, ms));
window.hero = async html => { for (const id of ["t","s","wrap"]) document.getElementById(id).style.opacity = 0;
  const h = document.getElementById("hero"); h.style.opacity = 0; await sleep(300); h.innerHTML = html; h.style.opacity = 1 };
window.scene = (title, sub, kind, w, h, url, maxW = 960, maxH = 1440) => new Promise(async res => {
  const hero = document.getElementById("hero"); hero.style.opacity = 0;
  const T = document.getElementById("t"), S = document.getElementById("s"), W = document.getElementById("wrap");
  T.style.opacity = S.style.opacity = W.style.opacity = 0; await sleep(350);
  T.textContent = title; S.innerHTML = sub;
  const s = Math.min(maxW / w, maxH / h, 2.2);
  W.innerHTML = '<div class="frame ' + kind + '"><div class="inner" style="width:' + w*s + 'px;height:' + h*s + 'px"><iframe id="f" width="' + w + '" height="' + h + '" style="transform:scale(' + s + ')"></iframe></div></div>' + (kind === "laptop" ? '<div class="base"></div>' : "");
  const f = document.getElementById("f"); f.onload = () => { T.style.opacity = S.style.opacity = W.style.opacity = 1; res() }; f.src = url;
});
window.doc = () => document.getElementById("f").contentDocument;
window.win = () => document.getElementById("f").contentWindow;
window.act = sel => { const el = doc().querySelector(sel); el && el.click() };
</script></body></html>`;

const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ viewport: { width: 1080, height: 1920 }, recordVideo: { dir: OUT, size: { width: 1080, height: 1920 } } });
await ctx.route(BASE + "/__stage", r => r.fulfill({ contentType: "text/html", body: STAGE }));
const p = await ctx.newPage();
await p.goto(BASE + "/__stage");
const ev = (fn, ...a) => p.evaluate(fn, ...a);
const wait = ms => p.waitForTimeout(ms);
const login = (u, pw) => ev(([u, pw]) => fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: u, password: pw }) }), [u, pw]);
await ev(() => fetch("/api/logout", { method: "POST" }));

// 1 intro
await ev(() => hero(`<img src="/logo.webp" style="width:720px;border-radius:28px;background:#fff;padding:18px 26px"><h1>Restar Solar 储能 App</h1><p>自有品牌 · 不显示主板品牌<br>手机 · 平板 · 电脑 · 折叠屏 全适配</p>`));
await wait(3500);
// 2 phone live flow
await ev(() => scene("实时能量流", "光伏 / 市电输入 · 电池电量 · 温度<br>AC / USB 输出功率", "phone", 393, 852, "/"));
await wait(600); await ev(() => act("#bDemo")); await wait(4500);
// 3 toggle
await ev(() => { document.getElementById("t").textContent = "一键开关输出"; document.getElementById("s").innerHTML = "AC 插座 / USB 一键开关<br>以机器回读的真实状态为准" });
await wait(1200); await ev(() => act("#pAc")); await wait(1600); await ev(() => act("#pAc")); await wait(1200);
await ev(() => act("#pUsb")); await wait(1400); await ev(() => act("#pUsb")); await wait(1200);
// 4 history
await ev(() => { document.getElementById("t").textContent = "云端历史曲线"; document.getElementById("s").innerHTML = "发电 · 用电 · 电量变化<br>24小时 / 7天 / 30天" });
await ev(() => act("#bHist")); await wait(4000);
// 5 account + remote
await login("demo", process.env.DEMO_PW);
await ev(() => scene("账号 · 多台设备 · 远程查看", "一个账号管理所有一体机<br>机器旁手机连着蓝牙时，在外面也能看、能开关", "phone", 393, 852, "/"));
await wait(1500); await ev(() => act("#bAcct")); await wait(3000);
await ev(() => act(".dev")); await wait(3000);
// 6 fold open
await ev(() => scene("折叠屏展开 · 自动双栏", "华为 Mate X / 三星 Fold / 荣耀 Magic V", "phone", 884, 1104, "/"));
await wait(600); await ev(() => act("#bDemo")); await wait(4000);
// 7 tri-fold
await ev(() => scene("三折叠 · 大屏", "华为 Mate XT 三折叠全展开", "tablet", 1060, 744, "/"));
await wait(600); await ev(() => act("#bDemo")); await wait(3800);
// 8 flip / small
await ev(() => scene("二折叠 · 小折叠 · 外屏", "翻盖小折叠、折叠外屏也能完整显示", "phone", 344, 882, "/", 960, 1380));
await wait(600); await ev(() => act("#bDemo")); await wait(3500);
// 9 iPad
await ev(() => scene("iPad · 平板", "大屏看曲线更清楚", "tablet", 820, 1180, "/", 960, 1380));
await wait(600); await ev(() => act("#bDemo")); await wait(3800);
// 10 MacBook
await ev(() => scene("MacBook · 电脑", "浏览器打开就能用，不用装软件", "laptop", 1440, 900, "/", 900, 1000));
await wait(600); await ev(() => act("#bDemo")); await wait(4000);
// 11 admin
await login("admin", process.env.ADMIN_PW);
await ev(() => scene("管理后台", "卖出去的每一台：在线状态 · 电量 · 功率<br>一个页面全部看到", "laptop", 1440, 900, "/admin.html", 900, 1000));
await wait(4500);
// 12 outro
await ev(() => hero(`<img src="/logo.webp" style="width:520px;border-radius:22px;background:#fff;padding:12px 18px"><h1>原厂报价</h1><p class="big">¥30,000</p><h1>自己做 ✓</h1><p>安卓 Chrome 直接连蓝牙<br>苹果手机用 Bluefy 浏览器<br>下一步：接上我们一体机的蓝牙协议</p>`));
await wait(5000);

const vid = p.video(); await ctx.close(); await browser.close();
const webm = await vid.path();
const mp4 = OUT + "/yitiji-app-demo.mp4";
// trim the blank first frames, H.264 + yuv420p so WeChat / iPhone play it
execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "0.6", "-i", webm, "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", mp4]);
console.log(mp4);

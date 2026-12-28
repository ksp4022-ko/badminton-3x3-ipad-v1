// 檢查更新：最新版、有新版（含 Service Worker 與網頁快取）、離線三種情況，資料必須保留。
const fs = require('fs');
const http = require('http');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const current = require('../package.json').version;
const legacyUa = 'Mozilla/5.0 (iPad; CPU OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1';
const modernUa = legacyUa.replace('12_5_7', '17_6').replace('12.1.2', '17.6');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
let served = current;
let broken = false;
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html');
  const file = path.join(root, name);
  if (broken || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(broken ? 503 : 404); res.end(); return; }
  let body = fs.readFileSync(file);
  if (name === '/index.html') body = body.toString().replace(`APP_VERSION = '${current}'`, `APP_VERSION = '${served}'`);
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
  res.end(body);
});

async function run(browser, base, label, userAgent, query) {
  served = current; broken = false;
  const context = await browser.newContext({ viewport: { width: 1024, height: 700 }, isMobile: true, hasTouch: true, userAgent });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + query);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate(() => {
    const api = window.__badmintonIpadV1, st = api.getState();
    st.players = [{ id: 'keep', name: '保留', games: 7, color: '#bfdbfe', zone: 'court1', slot: 2, sortOrder: 1, isActive: true }];
    api.setState(st);
  });
  const title = () => page.locator('#modalTitle').innerText();
  const check = async () => {
    await page.evaluate(() => { document.getElementById('modalTitle').textContent = ''; document.getElementById('checkUpdateBtn').__tapHandler(new Event('click', { cancelable: true })); });
    await page.waitForFunction(() => document.getElementById('modalTitle').textContent !== '');
  };
  const tapOk = () => page.evaluate(() => document.getElementById('modalOkBtn').__tapHandler(new Event('click', { cancelable: true })));
  await check(); assert.equal(await title(), '已是最新版', label); await tapOk();
  broken = true; await check(); assert.equal(await title(), '無法檢查更新', label); await tapOk(); broken = false;
  served = '9.0.0'; await check(); assert.equal(await title(), '有新版本 v9.0.0', label);
  await Promise.all([page.waitForURL(/updated=9\.0\.0/), tapOk()]);
  await page.waitForFunction(() => window.__badmintonIpadV1);
  assert.equal(await page.locator('#adminVersion').textContent(), 'v9.0.0', label);
  assert.deepEqual(await page.evaluate(() => { const p = window.__badmintonIpadV1.getState().players[0]; return [p.name, p.games, p.zone, p.slot]; }), ['保留', 7, 'court1', 2], label);
  // 重新開啟主畫面 App（同一網址）也要拿到新版，不受 max-age 影響。
  served = '9.0.1'; await page.goto(base + query);
  await page.waitForFunction(() => window.__badmintonIpadV1);
  assert.equal(await page.locator('#adminVersion').textContent(), 'v9.0.1', label + ' reopen');
  assert.deepEqual(errors, [], label);
  await context.close();
  console.log('PASS ' + label + ' update check');
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  try {
    await run(browser, base, 'legacy', legacyUa, '');
    await run(browser, base, 'modern', modernUa, '');
    await run(browser, base, 'classic', legacyUa, '?classic=1&debug=1');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

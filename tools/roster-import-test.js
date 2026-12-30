// 由 V10 匯入聚會人員：選場地＋時段 → 日期 → 預覽 → 整份換掉。用假 API；新舊 iPad 都測。
const path = require('path');
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const { chromium } = require('playwright');
const url = 'file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');
const UA = (v) => 'Mozilla/5.0 (iPad; CPU OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';
const shots = process.argv[2];
const event = (id, eventDate, name, confirmedCount, maxPeople) => ({ id, eventDate, name, confirmedCount, maxPeople, status: 'open' });
const EVENTS = {
  kangxuan: [event('k1', '2026-12-31', '康軒｜2200-2400', 5, 22), event('k2', '2027-01-02', '測試臨打 | 1000～1200', 4, 8)],
  rian: [event('r1', '2026-12-31', '日安｜1000-1200', 14, 14), event('r3', '2027-01-11', '日安| 1000-1200', 12, 14), event('r2', '2027-01-04', '日安｜1000-1200', 3, 14)],
};
const ROSTER = { event: EVENTS.rian[2], fixedConfirmed: [{ id: 'a', name: '阿德', orderNo: 2 }, { id: 'b', name: 'Tom', orderNo: 1 }], tempConfirmed: [{ id: 'c', name: '小美', orderNo: 3 }], fixedWaiting: [{ id: 'd', name: '候補人' }], tempWaiting: [], fixedLeave: [{ id: 'e', name: '請假人' }] };

// 快速開場第 1 步也能匯入：只填文字框，走完流程才成為名單。
async function quickStart(browser, version, origin) {
  const tag = version.split('_')[0];
  const context = await browser.newContext({ viewport: tag === 'phone' ? { width: 390, height: 844 } : { width: 1180, height: 820 }, isMobile: true, hasTouch: true, userAgent: UA(tag === 'phone' ? '18_6' : version) });
  await context.route('**/api/v7-shuttle/**', (route) => {
    const site = (/sites\/([^/]+)\/events/.exec(route.request().url()) || [])[1];
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, data: site ? EVENTS[site] : ROSTER }) });
  });
  const page = await context.newPage(); page.setDefaultTimeout(12000); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (window === window.top && !localStorage.getItem('badminton3x3.ipad.v1.state')) localStorage.setItem('badminton3x3.ipad.v1.state', JSON.stringify({ players: [{ id: 'one', name: 'Tom', zone: 'court1', slot: 1, games: 7, color: '#fecaca', isActive: true }, { id: 'two', name: '舊人', zone: 'rest', slot: null, games: 2, color: '#bfdbfe', isActive: true }], settings: { courtCount: 2, autoCallMode: 'off' } })); });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('badminton3x3.ipad.v1.state')).players.filter((p) => p.isActive !== false).map((p) => [p.name, p.zone, p.games]));
  const open = async () => { await page.goto(origin + '/setup-test.html?formal=1'); await page.waitForFunction(() => !document.getElementById('gf-import').disabled); };
  const shot = async (name) => { if (shots) await page.screenshot({ path: shots + '/quick-' + tag + '-' + name + '.png' }); };
  const engine = page.frameLocator('#setup-engine');
  const roster = page.locator('#gf-roster');
  const fill = async () => {
    await page.tap('#gf-import'); await engine.locator('.roster-combo').first().waitFor(); await shot('1');
    await engine.locator('.roster-combo[data-combo="2"]').tap(); await engine.locator('#modalOkBtn').tap();
    await engine.locator('.roster-preview').waitFor(); await shot('2');
    assert.equal(await roster.inputValue(), 'Tom\n舊人');
    await engine.locator('#modalOkBtn').tap(); await page.locator('#setup-engine').waitFor({ state: 'hidden' });
    assert.equal(await roster.inputValue(), 'Tom\n阿德\n小美');
  };
  await open(); await shot('0');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  // 取消：名單不變，頁面可繼續操作。
  await page.tap('#gf-import'); await engine.locator('.roster-combo').first().waitFor(); await engine.locator('#modalCancelBtn').tap();
  await page.locator('#setup-engine').waitFor({ state: 'hidden' }); assert.equal(await roster.inputValue(), 'Tom\n舊人');
  assert.equal(await page.evaluate(() => document.getElementById('setup-engine').contentDocument.documentElement.classList.contains('rosterPickOnly')), false);
  // 匯入後返回：還原成進入前。
  await fill(); assert.match(await page.locator('#gf-notice').innerText(), /已填入 3 人/); await shot('3');
  await page.tap('#gf-back'); await page.waitForURL(/index\.html/);
  assert.deepEqual(await saved(), [['Tom', 'court1', 7], ['舊人', 'rest', 2]]);
  // 匯入、再加一人、走完：成為正式名單，場次歸零，原有的人保留顏色。
  await open(); await fill(); await roster.fill('Tom\n阿德\n小美\n現場來'); await page.tap('#gf-forward');
  await page.locator('section[data-step="1"]').waitFor(); await page.tap('#gf-voice button[data-mode="off"]');
  for (const step of [2, 3, 4]) { await page.tap('#gf-forward'); await page.locator('section[data-step="' + step + '"]').waitFor(); }
  await page.tap('#gf-forward'); await engine.locator('#modalMask.show').waitFor(); await engine.locator('#modalOkBtn').tap();
  await page.waitForURL(/index\.html/);
  assert.deepEqual((await saved()).sort(), [['Tom', 'rest', 0], ['阿德', 'rest', 0], ['小美', 'rest', 0], ['現場來', 'rest', 0]].sort());
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('badminton3x3.ipad.v1.state')).players.filter((p) => p.name === 'Tom')[0].color), '#fecaca');
  assert.deepEqual(errors, []); await context.close(); console.log('PASS quick start V10 import ' + version);
}

async function run(browser, version) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, userAgent: UA(version) });
  const requests = []; let mode = 'ok', release = null;
  await context.route('**/api/v7-shuttle/**', async (route) => {
    const u = new URL(route.request().url()); requests.push(u);
    const site = (/sites\/([^/]+)\/events/.exec(u.pathname) || [])[1];
    if (mode === 'down' || (mode === 'rian-down' && site === 'rian')) return route.abort();
    if (mode === 'slow') await new Promise((resolve) => { release = resolve; });
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, data: site ? EVENTS[site] : (u.pathname.includes('/k2/') ? { event: EVENTS.kangxuan[1], fixedConfirmed: [], tempConfirmed: [] } : ROSTER) }) });
  });
  const page = await context.newPage(); page.setDefaultTimeout(12000); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url); await page.waitForFunction(() => window.StatusAdmin || document.documentElement.classList.contains('legacyIpad'));
  await page.evaluate(() => {
    const api = window.__badmintonIpadV1, st = api.getState();
    st.players = [1, 2, 3, 4].map((n) => ({ id: 'old' + n, name: '舊' + n, games: 5, color: '#bfdbfe', zone: 'court1', slot: n, sortOrder: n, isActive: true }));
    st.playedTogether = { x: 1 }; st.settings.courtCount = 2; api.setState(st); api.render();
  });
  const names = () => page.evaluate(() => window.__badmintonIpadV1.getState().players.map((p) => p.name));
  const text = (id) => page.evaluate((id) => document.getElementById(id).textContent, id);
  const start = () => page.evaluate(() => window.__badmintonIpadV1.showRosterImportDialog());
  const combos = async () => { await page.waitForSelector('.roster-combo'); return page.locator('.roster-combo strong').allInnerTexts(); };
  const shot = async (name) => { if (shots && version[0] === '1' && version[1] === '8') await page.screenshot({ path: shots + '/' + name + '.png' }); };

  // 真正的入口：設定 > 資料工具。舊的「更新日安名單」不存在。
  await page.evaluate(() => { const api = window.__badmintonIpadV1; api.openPanel(); document.getElementById('adminPasswordInput').value = api.getState().settings.adminPassword; });
  if (await page.isVisible('#adminLoginBtn')) await page.click('#adminLoginBtn');
  await page.waitForTimeout(300);
  if (await page.locator('#sideMenuroster').count()) await page.click('#sideMenuroster');
  else if (await page.locator('#statusTabsettings').count()) { await page.click('#statusTabsettings'); await page.evaluate(() => { const b = document.getElementById('importV10Btn'); for (const t of document.querySelectorAll('[id^=statusSetting]')) { if (b.offsetParent) break; t.click(); } }); }
  assert(!(await page.content()).includes('更新日安名單'));
  await page.locator('#importV10Btn').scrollIntoViewIfNeeded(); await shot('v10-0');
  await page.tap('#importV10Btn');
  assert.deepEqual(await combos(), ['康軒　週四 22:00–24:00', '康軒・測試臨打　週六 10:00–12:00', '日安　週一 10:00–12:00', '日安　週四 10:00–12:00']);
  assert(requests.every((u) => u.searchParams.get('status') === 'open')); await shot('v10-1');
  // 日期依先後排序；上一步回得去。
  await page.tap('.roster-combo[data-combo="2"]');
  assert.deepEqual(await page.locator('#rosterEventSelect option').allInnerTexts(), ['1/4（一）　正取 3/14 人', '1/11（一）　正取 12/14 人']); await shot('v10-2');
  await page.tap('#modalCancelBtn'); assert.equal((await combos()).length, 4); await page.tap('.roster-combo[data-combo="2"]');
  await page.tap('#modalOkBtn'); await page.waitForSelector('.roster-preview');
  assert(requests[requests.length - 1].pathname.includes('/events/r2/roster'));
  assert.match(await text('modalExtra'), /日安　週一 10:00–12:00日期：1\/4（一）正取：3 人Tom、阿德、小美/); await shot('v10-3');
  assert.deepEqual(await names(), ['舊1', '舊2', '舊3', '舊4']);
  await page.tap('#modalOkBtn'); await page.waitForFunction(() => !document.querySelector('#modalMask.show'));
  assert.deepEqual(await page.evaluate(() => window.__badmintonIpadV1.getState().players.map((p) => [p.name, p.zone, p.games])), [['Tom', 'rest', 0], ['阿德', 'rest', 0], ['小美', 'rest', 0]]);
  assert.deepEqual(await page.evaluate(() => window.__badmintonIpadV1.getState().playedTogether), {});
  // 沒有正取名單：不動現有名單。
  await start(); await combos(); await page.tap('.roster-combo[data-combo="1"]'); await page.tap('#modalOkBtn');
  await page.waitForFunction(() => /還沒有正取名單/.test(document.getElementById('modalMessage').textContent)); await page.tap('#modalCancelBtn');
  // 只有一個場地讀到：照常可選並提示；全部失敗：現有名單不變。
  mode = 'rian-down'; await start(); assert.equal((await combos()).length, 2); assert.match(await text('modalExtra'), /日安讀取失敗/); await page.tap('#modalCancelBtn');
  mode = 'down'; await start(); await page.waitForFunction(() => /讀取聚會失敗/.test(document.getElementById('modalMessage').textContent)); await page.tap('#modalCancelBtn');
  // 讀取中取消：晚到的資料不可蓋掉別的視窗；確認鍵要恢復。
  mode = 'slow'; await start(); await page.waitForTimeout(100); await page.tap('#modalCancelBtn'); mode = 'ok'; release(); await page.waitForTimeout(300);
  assert.equal(await page.locator('#modalMask.show').count(), 0); assert.notEqual(await page.evaluate(() => document.getElementById('modalOkBtn').style.display), 'none');
  assert.deepEqual(await names(), ['Tom', '阿德', '小美']); assert.deepEqual(errors, []);
  await context.close(); console.log('PASS V10 roster import iOS ' + version);
}
(async () => {
  const root = path.resolve(__dirname, '..');
  const types = { '.js': 'application/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css' };
  const server = http.createServer((req, res) => {
    const file = path.join(root, new URL(req.url, 'http://localhost').pathname);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream'); res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  try { await Promise.all([run(browser, '18_6'), run(browser, '12_5_7'), quickStart(browser, '18_6', origin), quickStart(browser, '12_5_7', origin), quickStart(browser, 'phone', origin)]); } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

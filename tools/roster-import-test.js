// 由 V10 匯入聚會人員：選場地＋時段 → 日期 → 預覽 → 整份換掉。用假 API；新舊 iPad 都測。
const path = require('path');
const assert = require('assert');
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
  const page = await context.newPage(); const errors = [];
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
  if (await page.locator('#statusTabsettings').count()) { await page.click('#statusTabsettings'); await page.evaluate(() => { const b = document.getElementById('importV10Btn'); for (const t of document.querySelectorAll('[id^=statusSetting]')) { if (b.offsetParent) break; t.click(); } }); }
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
  const browser = await chromium.launch();
  try { await Promise.all([run(browser, '18_6'), run(browser, '12_5_7')]); } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

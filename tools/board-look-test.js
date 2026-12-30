// 排場外觀選項：控制台點選、記住設定、版面不重疊、操作照常；舊 iPad 與預設畫面不變。
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const url = 'file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');
const UA = (v) => 'Mozilla/5.0 (iPad; CPU OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';
const shot = process.argv[2];

async function open(browser, version) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, userAgent: UA(version) });
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url); await page.waitForFunction(() => window.StatusAdmin);
  return { context, page, errors };
}
const seed = (page, total, courts, look) => page.evaluate(([total, courts, look]) => {
  const api = window.__badmintonIpadV1, st = api.getState(), zones = [];
  for (let i = 1; i <= courts; i++) zones.push('court' + i);
  zones.push('next1', 'next2');
  Object.assign(st.settings, { courtCount: courts, autoArrangeMode: true, rotateGroups: true }, look || {});
  st.settings['nextCount' + courts + 'x' + courts] = 2;
  st.players = Array.from({ length: total }, (_, i) => ({ id: 'p' + i, name: ['小明', 'Jerry', '柯山米'][i % 3], games: 1, color: '#bfdbfe', zone: zones[i >> 2] || 'rest', slot: zones[i >> 2] ? i % 4 + 1 : null, sortOrder: i, isActive: true }));
  api.setState(st); api.applyBoardLook();
}, [total, courts, look]);
const looks = (page) => page.evaluate(() => document.documentElement.className.split(' ').filter((c) => c.startsWith('look')).sort().join(' '));
const login = async (page) => { await page.evaluate(() => { window.__badmintonIpadV1.openPanel(); document.getElementById('adminPasswordInput').value = window.__badmintonIpadV1.getState().settings.adminPassword; }); if (await page.isVisible('#adminLoginBtn')) await page.click('#adminLoginBtn'); if (await page.locator('#sideMenulook').count()) await page.click('#sideMenulook'); else { await page.click('#statusTabsettings'); await page.click('#statusSettingsettings'); } };
const pick = (page, key) => page.click('.look-choice[data-look="' + key + '"]');
const layoutProblems = (page) => page.evaluate(() => {
  const R = (e) => e.getBoundingClientRect(), out = [], cards = [...document.querySelectorAll('#appShell .zone-card')], bar = document.getElementById('floatingGroup');
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  cards.forEach((c, i) => { const r = R(c); if (r.right > innerWidth || r.bottom > innerHeight || r.width < 120) out.push('off ' + c.dataset.zoneCard); if (hit(r, R(bar))) out.push('bar ' + c.dataset.zoneCard); cards.slice(i + 1).forEach((d) => { if (hit(r, R(d))) out.push(c.dataset.zoneCard + '/' + d.dataset.zoneCard); }); });
  document.querySelectorAll('#appShell .player-chip').forEach((e) => { if (R(e).height < 40) out.push('small chip'); const n = e.querySelector('.name'); if (n.scrollWidth > n.clientWidth + 1) out.push('cut ' + [n.textContent, n.scrollWidth, n.clientWidth, n.style.fontSize, e.clientWidth, getComputedStyle(e).padding, n.parentNode.parentNode.dataset.zone].join(' ')); });
  return out;
});

(async () => {
  const browser = await chromium.launch();
  try {
    // 新 iPad：預設沒有任何外觀類別；點選後立即生效且重開仍在。
    const { context, page, errors } = await open(browser, '18_6');
    await seed(page, 16, 2); assert.equal(await looks(page), '');
    await login(page);
    for (const key of ['lookLayout:big', 'lookCourt:green', 'lookSticker:outline', 'lookBar:bottom', 'lookDown:fixed']) { await pick(page, key); assert.equal(await page.getAttribute('.look-choice[data-look="' + key + '"]', 'aria-pressed'), 'true'); }
    const y = await page.evaluate(() => window.__badmintonIpadV1.getState().settings.floating.y);
    const chosen = await looks(page);
    for (const c of ['look-layout-big', 'look-court-green', 'look-sticker-outline', 'look-bar-bottom', 'look-down-fixed']) assert(chosen.includes(c), chosen);
    assert(!chosen.includes('look-net'));
    if (shot) { await page.locator('.look-options').scrollIntoViewIfNeeded(); await page.waitForTimeout(3000); await page.screenshot({ path: shot }); }
    await page.reload(); await page.waitForFunction(() => window.StatusAdmin); assert.equal(await looks(page), chosen);
    await page.waitForTimeout(400); assert.deepEqual(await layoutProblems(page), []);
    // 下場、移到休息區、開控制台照常；浮動按鈕原位置不被改寫。
    await page.click('[data-court="court1"]'); await page.click('#modalOkBtn');
    await page.waitForFunction(() => window.__badmintonIpadV1.getState().players.filter((p) => p.zone === 'court1' && p.games === 1).length === 4);
    await page.waitForTimeout(500);
    const id = await page.evaluate(() => window.__badmintonIpadV1.getState().players.find((p) => p.zone === 'next2').id);
    await page.tap('#nextRow [data-player-id="' + id + '"]'); await page.waitForTimeout(400); await page.waitForFunction(() => /^快速休息：移動 .+ 到休息區$/.test(document.getElementById('quickRestButton').getAttribute('aria-label'))); await page.tap('#quickRestButton');
    await page.waitForFunction((id) => window.__badmintonIpadV1.getState().players.find((p) => p.id === id).zone === 'rest', id);
    assert.equal(await page.evaluate(() => window.__badmintonIpadV1.getState().settings.floating.y), y);
    await page.tap('#floatButton'); await page.waitForFunction(() => document.body.classList.contains('admin-panel-open'));
    // 說明文字跟著「輔助說明」開關；選了人之後的提示不受影響。
    for (const [id, shown] of [['helperTextOffBtn', false], ['helperTextOnBtn', true]]) { await page.evaluate((id) => document.getElementById(id).click(), id); assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#quickRestButton .quick-rest-text')).display !== 'none'), shown); }
    // 每種組合與人數都不重疊、不截字；休息區人多時變兩排。
    await page.evaluate(() => window.__badmintonIpadV1.openPanel && document.body.classList.contains('admin-panel-open') && document.querySelector('#floatPanel button').click());
    await page.reload(); await page.waitForFunction(() => window.StatusAdmin);
    for (const lookLayout of ['big', 'split']) for (const lookBar of ['side', 'bottom']) for (const lookSticker of ['', 'card', 'pill', 'outline', 'tilt']) for (const [total, courts] of [[16, 2], [26, 2], [22, 3], [28, 4]]) {
      await seed(page, total, courts, { lookLayout, lookBar, lookSticker, lookCourt: 'blue', lookNet: 'on', lookDown: 'fixed' });
      const bad = await layoutProblems(page); assert.deepEqual(bad, [], bad.slice(0, 4).join(' | ') + ' @ ' + [lookLayout, lookBar, lookSticker, total, courts].join('/'));
    }
    await seed(page, 26, 2, { lookLayout: 'big', lookBar: 'bottom' });
    assert.equal(await page.evaluate(() => document.getElementById('nextRow').style.getPropertyValue('--rest-lines')), '2');
    assert(await page.evaluate(() => { const rest = document.querySelector('[data-zone-card="rest"]').getBoundingClientRect(), next = document.querySelector('[data-zone-card="next2"]').getBoundingClientRect(); return rest.left >= next.right && Math.abs(rest.top - next.top) < 2; }), '休息區在預備區右側');
    // 一鍵「原本」全部還原。
    await login(page); await page.click('.look-group[aria-label="一鍵搭配"] .look-choice:first-child'); assert.equal(await looks(page), ''); assert.equal(await page.locator('#quickRestButton').count(), 0);
    assert.deepEqual(errors, []); await context.close(); console.log('PASS new iPad looks');

    // 舊 iPad：設定存在也不套用，選項停用。
    const old = await open(browser, '12_5_7');
    await seed(old.page, 16, 2, { lookLayout: 'big', lookCourt: 'green', lookSticker: 'pill', lookBar: 'side' }); assert.equal(await looks(old.page), ''); assert.equal(await old.page.locator('#quickRestButton').count(), 0);
    assert.equal(await old.page.evaluate(() => [...document.querySelectorAll('.look-choice')].every((b) => b.disabled)), true);
    assert.deepEqual(old.errors, []); await old.context.close(); console.log('PASS legacy unchanged');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

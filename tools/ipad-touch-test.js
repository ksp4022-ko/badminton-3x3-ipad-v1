// 新 iPad 主畫面 App：狀態列不蓋住排場／控制台／快速開場；手指按在名牌上也能捲動休息區，且不會誤選。
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const file = (name) => 'file:///' + path.resolve(__dirname, '..', name).replace(/\\/g, '/');
const shots = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1' });
    const page = await context.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    const cdp = await context.newCDPSession(page);
    const top = (selector) => page.evaluate((s) => document.querySelector(s).getBoundingClientRect().top, selector);
    await page.goto(file('index.html')); await page.waitForFunction(() => window.StatusAdmin);
    await page.evaluate(() => {
      const api = window.__badmintonIpadV1, st = api.getState();
      Object.assign(st.settings, { courtCount: 2, nextCount2x2: 2, lookLayout: 'big', lookSticker: 'tilt', lookBar: 'bottom', lookDown: 'fixed', lookCourt: 'wood' });
      st.players = Array.from({ length: 22 }, (_, i) => ({ id: 'p' + i, name: '球員' + i, games: 0, color: '#bfdbfe', zone: i < 4 ? 'court2' : 'rest', slot: i < 4 ? i + 1 : null, sortOrder: i, isActive: true }));
      api.setState(st); api.applyBoardLook(); api.render();
    });
    await page.waitForTimeout(500);
    const before = await top('#courtRow .zone-card'); assert(before <= 12, 'no status bar keeps the old top: ' + before);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 32, bottom: 20 } }); await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => { const d = document.createElement('div'); d.style.paddingTop = 'var(--safe-top)'; document.body.appendChild(d); const v = getComputedStyle(d).paddingTop; d.remove(); return v; }), '32px');
    assert(await top('#courtRow .zone-card') >= 40);
    const title = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#courtRow .preview-flip-face:not([hidden])') || document.querySelector('#courtRow .zone-title')); return r.getBoundingClientRect().top; });
    assert(title >= 55, 'court title under the status bar blur: ' + title);
    const grid = () => page.evaluate(() => { const g = document.querySelector('.rest-board-grid'); return { top: g.scrollTop, max: g.scrollHeight - g.clientHeight, end: document.getElementById('nextRow').classList.contains('rest-end') }; });
    assert((await grid()).max > 60); assert.equal((await grid()).end, false);
    if (shots) await page.screenshot({ path: shots + '/touch-0.png' });
    // 按在名牌上往上滑，停住再放開。
    const swipe = async (dy) => {
      const box = await page.evaluate(() => { const g = document.querySelector('.rest-board-grid').getBoundingClientRect(); const c = [...document.querySelectorAll('.rest-board-player .player-chip')].map((e) => e.getBoundingClientRect()).filter((r) => r.top > g.top + 60 && r.bottom < g.bottom - 20)[0]; return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [box] });
      for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x, y: box.y + dy * i / 12 }] }); await page.waitForTimeout(16); }
      await page.waitForTimeout(500);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(500);
    };
    await swipe(-110);
    const moved = await grid(); assert(moved.top > 50, 'rest list did not scroll: ' + JSON.stringify(moved));
    assert.equal(await page.locator('.player-chip.selected').count(), 0, 'scrolling selected a player');
    for (let i = 0; i < 6 && !(await grid()).end; i++) await swipe(-110);
    assert.equal((await grid()).end, true);
    if (shots) await page.screenshot({ path: shots + '/touch-1.png' });
    // 滑完之後點選照常。
    const chip = page.locator('.rest-board-player .player-chip').last(); await chip.tap(); await page.waitForTimeout(300);
    assert.equal(await page.locator('#nextRow .player-chip.selected').count(), 1);
    // 控制台與快速開場的標題列。
    await page.evaluate(() => window.__badmintonIpadV1.openPanel()); await page.waitForTimeout(300);
    assert(await page.evaluate(() => { const b = document.querySelector('.admin-v2 .panel-head button').getBoundingClientRect(); return b.top + b.height / 2; }) >= 60);
    if (shots) await page.screenshot({ path: shots + '/touch-2.png' });
    await page.goto(file('setup-test.html') + '?formal=1'); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 32, bottom: 20 } }); await page.waitForTimeout(300);
    assert(await page.evaluate(() => { const b = document.getElementById('gf-back').getBoundingClientRect(); return b.top + b.height / 2; }) >= 60);
    if (shots) await page.screenshot({ path: shots + '/touch-3.png' });
    assert.deepEqual(errors.filter((m) => !/cross-origin|SecurityError/.test(m)), []);
    console.log('PASS iPad status bar and rest scrolling');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

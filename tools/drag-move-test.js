// 新 iPad 按住拖動貼紙：真觸控事件。空位／互換／休息區／快速休息／彈回；點選、捲動、開關與舊 iPad 不受影響。
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const url = 'file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');
const UA = (v) => 'Mozilla/5.0 (iPad; CPU OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const shots = process.argv[2];

async function open(browser, version, look) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, userAgent: UA(version) });
  const page = await context.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await context.newCDPSession(page);
  await page.goto(url); await page.waitForFunction(() => window.StatusAdmin || document.documentElement.classList.contains('legacyIpad'));
  await page.evaluate((look) => {
    const api = window.__badmintonIpadV1, st = api.getState();
    Object.assign(st.settings, { courtCount: 2, nextCount2x2: 2, autoArrangeMode: false }, look);
    const zones = ['court1', 'next1'];
    st.players = Array.from({ length: 22 }, (_, i) => ({ id: 'p' + i, name: '球員' + i, games: i, color: '#bfdbfe', zone: zones[i >> 2] || 'rest', slot: zones[i >> 2] ? i % 4 + 1 : null, sortOrder: i, isActive: true }));
    api.setState(st); api.applyBoardLook(); api.render();
  }, look);
  await page.waitForTimeout(500);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  const center = async (selector) => { const b = await page.locator(selector).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const where = (id) => page.evaluate((id) => { const p = window.__badmintonIpadV1.getState().players.find((x) => x.id === id); return p.zone + ':' + p.slot; }, id);
  const drag = async (from, to, options = {}) => {
    const a = typeof from === 'string' ? await center(from) : from, b = typeof to === 'string' ? await center(to) : to;
    await touch('touchStart', a); await page.waitForTimeout(options.hold === undefined ? 330 : options.hold);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }); await page.waitForTimeout(12); }
    if (options.during) await options.during();
    await touch('touchEnd'); await page.waitForTimeout(options.settle || 700);
  };
  const clean = async () => { assert.equal(await page.locator('.drag-ghost,.drag-source,.drag-over,.preview-move-clone').count(), 0); assert.equal(await page.locator('.player-chip.selected').count(), 0); };
  return { context, page, errors, touch, center, where, drag, clean };
}
const chip = (id) => '#appShell [data-player-id="' + id + '"]';
const slot = (zone, n) => '.slot[data-zone="' + zone + '"][data-slot="' + n + '"]';

async function modern(browser, tag, look) {
  const t = await open(browser, '18_6', look), { page, drag, where, clean } = t;
  const shot = async (n) => { if (shots) await page.screenshot({ path: shots + '/drag-' + tag + '-' + n + '.png' }); };
  // 空位、互換。
  await drag(chip('p8'), slot('court2', 2), { during: async () => { assert.equal(await page.locator('.drag-ghost').count(), 1); assert.equal(await page.locator(slot('court2', 2) + '.drag-over').count(), 1); assert.equal(await where('p8'), 'rest:null'); await shot('0'); } });
  assert.equal(await where('p8'), 'court2:2'); await clean();
  await drag(chip('p8'), slot('next1', 1), { during: () => shot('1') });
  assert.equal(await where('p8'), 'next1:1'); assert.equal(await where('p4'), 'court2:2'); await clean();
  // 休息區與快速休息。
  // 預設版面的休息區可能只露出左半，放在看得到的部分。
  const rest = await page.locator('.rest-board-card').boundingBox(); assert(rest.x < 1120, 'rest card visible: ' + JSON.stringify(rest));
  // 浮動工具列蓋住左側貼紙的左半，從露出的右側按住。
  const p8 = await page.locator(chip('p8')).boundingBox();
  await drag({ x: p8.x + p8.width - 18, y: p8.y + p8.height / 2 }, { x: rest.x + 40, y: rest.y + 30 }, { during: async () => { assert.equal(await page.locator('.rest-board-card.drag-over').count(), 1); await shot('2'); } });
  assert.equal(await where('p8'), 'rest:null'); await clean();
  if (look.lookBar) { await drag(chip('p4'), '#quickRestButton', { during: () => shot('3') }); assert.equal(await where('p4'), 'rest:null'); await clean(); }
  // 空白處與原位：彈回，紀錄不變。
  const logs = () => page.evaluate(() => window.__badmintonIpadV1.getState().gameLog.length), before = await logs();
  await drag(chip('p1'), { x: 1178, y: 818 }); assert.equal(await where('p1'), 'court1:2'); await clean();
  await drag(chip('p1'), slot('court1', 2)); assert.equal(await where('p1'), 'court1:2'); await clean(); assert.equal(await logs(), before);
  // 按住不動再放：不移動也不選取；拖到場地標題不會觸發下場。
  await drag(chip('p1'), chip('p1')); await clean();
  await drag(chip('p1'), '[data-court="court1"]'); assert.equal(await page.locator('#modalMask.show').count(), 0); assert.equal(await where('p1'), 'court1:2'); await clean();
  // 沒按住就滑：不拖。
  await drag(chip('p1'), slot('court2', 1), { hold: 0 }); assert.equal(await where('p1'), 'court1:2'); assert.equal(await page.locator('.drag-ghost').count(), 0);
  // 拖動中畫面重畫（例如手機遙控）仍可放下；人已被移走則彈回。
  await drag(chip('p2'), slot('court2', 3), { during: () => page.evaluate(() => window.__badmintonIpadV1.render()) }); assert.equal(await where('p2'), 'court2:3'); await clean();
  await drag(chip('p2'), slot('court2', 4), { during: () => page.evaluate(() => { const api = window.__badmintonIpadV1, st = api.getState(); st.players.find((p) => p.id === 'p2').zone = 'rest'; st.players.find((p) => p.id === 'p2').slot = null; api.setState(st); api.render(); }) }); assert.equal(await where('p2'), 'rest:null'); await clean();
  // 點選照舊；拖別人時清掉先前的選取。
  await page.tap(chip('p5')); await page.waitForTimeout(400); assert.equal(await page.locator(chip('p5') + '.selected').count(), 1);
  await drag(chip('p6'), slot('court2', 1)); assert.equal(await where('p6'), 'court2:1'); assert.equal(await where('p5'), 'next1:2'); await clean();
  await page.tap(chip('p5')); await page.waitForTimeout(400); await page.tap(slot('court2', 4)); await page.waitForTimeout(700); assert.equal(await where('p5'), 'court2:4');
  // 休息區：直接滑是捲動；按住再往上拖是移動，不捲動。
  if (look.lookLayout) {
    const scroll = () => page.evaluate(() => document.querySelector('.rest-board-grid').scrollTop);
    const c = await t.center('.rest-board-player:nth-child(5) .player-chip');
    await drag(c, { x: c.x, y: c.y - 90 }, { hold: 0 }); assert(await scroll() > 40); await clean();
    const top = await scroll(); const id = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).closest('.player-chip').dataset.playerId, [c.x, c.y]);
    await drag(c, slot('next2', 1), { during: async () => assert.equal(await scroll(), top) }); assert.equal(await where(id), 'next2:1'); await clean();
  }
  // 設定開關：存在、預設開、關掉後不再拖動且重開仍關。
  const toggle = page.locator('.status-toggle[data-setting-label="按住拖動貼紙"]'); assert.equal(await toggle.count(), 1); assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await toggle.evaluate((b) => b.click()); assert.equal(await page.evaluate(() => window.__badmintonIpadV1.getState().settings.dragMoveEnabled), false);
  await page.reload(); await page.waitForFunction(() => window.StatusAdmin); await page.waitForTimeout(500);
  const at = await where('p0'); await drag(chip('p0'), slot('next2', 2)); assert.equal(await where('p0'), at); assert.equal(await page.locator('.drag-ghost').count(), 0);
  assert.deepEqual(t.errors, []); await t.context.close(); console.log('PASS drag ' + tag);
}
async function legacy(browser) {
  const t = await open(browser, '12_5_7', {});
  await t.drag(chip('p0'), slot('court2', 1), { during: async () => assert.equal(await t.page.locator('.drag-ghost').count(), 0) });
  assert.equal(await t.where('p0'), 'court1:1'); assert.equal(await t.page.locator('.status-toggle[data-setting-label="按住拖動貼紙"]').count(), 0);
  assert.deepEqual(t.errors, []); await t.context.close(); console.log('PASS legacy iPad has no drag');
}
(async () => {
  const browser = await chromium.launch();
  try {
    await Promise.all([modern(browser, 'big', { lookLayout: 'big', lookCourt: 'wood', lookSticker: 'tilt', lookBar: 'bottom', lookDown: 'fixed' }), modern(browser, 'default', {}), legacy(browser)]);
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

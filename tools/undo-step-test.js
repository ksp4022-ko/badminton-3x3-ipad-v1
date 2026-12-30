// 回復上一步（新 iPad）：移動、互換、休息、下場（三種排場模式）、上場、重組、隨機填滿都能退回；按鈕大小、文字與舊 iPad。
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const url = 'file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');
const UA = (v) => 'Mozilla/5.0 (iPad; CPU OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const shots = process.argv[2];
const BIG = { lookLayout: 'big', lookCourt: 'wood', lookSticker: 'tilt', lookBar: 'bottom', lookDown: 'fixed' };
async function open(browser, version, viewport) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, userAgent: UA(version), deviceScaleFactor: shots ? 2 : 1 });
  const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url); await page.waitForFunction(() => window.StatusAdmin || document.documentElement.classList.contains('legacyIpad'));
  const seed = async (settings, total) => { await page.evaluate(([settings, total]) => {
    const api = window.__badmintonIpadV1, st = api.getState(), zones = ['court1', 'court2', 'next1', 'next2'];
    Object.assign(st.settings, { courtCount: 2, nextCount2x2: 2, autoArrangeMode: false, rotateGroups: false, helperTextEnabled: false, colorTheme: 'f', autoCallEnabled: false }, settings);
    st.players = Array.from({ length: total }, (_, i) => ({ id: 'p' + i, name: '球員' + i, games: i % 3, color: '#bfdbfe', zone: zones[i >> 2] || 'rest', slot: zones[i >> 2] ? i % 4 + 1 : null, sortOrder: i, isActive: true })); st.gameLog = []; st.playedTogether = {};
    api.setState(st); document.documentElement.classList.add('theme-f'); api.applyBoardLook(); api.render();
  }, [settings, total]); await page.waitForTimeout(150); };
  // 位置、場次、手動組、輪換記憶、同場次數、上次呼叫、對戰紀錄筆數。
  const board = () => page.evaluate(() => { const s = window.__badmintonIpadV1.getState(); return JSON.stringify([s.players.map((p) => [p.id, p.zone, p.slot, p.games, !!p.manualGroup, p.rotationStayed || 0, !!p.rotationHeld]), s.playedTogether || {}, s.settings.lastCallPlayers, s.settings.lastCallCourt, s.gameLog.filter((l) => /ourtDown/.test(l.action)).length]); });
  const ready = () => page.evaluate(() => document.getElementById('undoStepButton').classList.contains('ready'));
  const undo = async (confirm) => { await page.tap('#undoStepButton', { force: true }); if (confirm) { await page.locator('#modalMask.show').waitFor(); await page.tap('#modalOkBtn'); } await page.waitForTimeout(120); };
  const down = async (zone) => { await page.evaluate((z) => { window.__badmintonIpadV1.courtDown(z); }, zone); await page.locator('#modalMask.show').waitFor(); await page.tap('#modalOkBtn'); await page.waitForTimeout(200); while (await page.locator('#modalMask.show').count()) { await page.tap('#modalOkBtn'); await page.waitForTimeout(100); } };
  return { context, page, errors, seed, board, ready, undo, down };
}
async function rules(browser) {
  const t = await open(browser, '18_6', { width: 1180, height: 820 }), { page, seed, board, ready, undo, down } = t;
  await seed(BIG, 20); assert.equal(await ready(), false); let start = await board();
  await undo(false); assert.equal(await board(), start);
  // 點選移動、互換、快速休息：不用確認，依序退回。
  const act = (id, zone, slot) => page.evaluate(([id, zone, slot]) => { const a = window.__badmintonIpadV1; a.movePlayer(id, zone, slot); a.render(); }, [id, zone, slot]);
  await act('p16', 'court1', 1); const one = await board(); await act('p4', 'next1', 2); const two = await board(); await act('p1', 'rest', null);
  assert.equal(await ready(), true); await undo(false); assert.equal(await board(), two); await undo(false); assert.equal(await board(), one); await undo(false); assert.equal(await board(), start); assert.equal(await ready(), false);
  await act('p1', 'court1', 2); assert.equal(await ready(), false, '沒有移動不算一步');
  // 下場：三種模式、滿場與人數不足。
  for (const mode of [{}, { autoArrangeMode: true }, { autoArrangeMode: true, rotateGroups: true }]) for (const total of [20, 16, 12, 11, 9]) {
    await seed({ ...BIG, ...mode }, total); start = await board(); const tag = JSON.stringify(mode) + total;
    await down('court1'); const first = await board(); assert.notEqual(first, start, tag);
    if (await page.evaluate(() => window.__badmintonIpadV1.getState().players.some((p) => p.zone === 'court2'))) { await down('court2'); await undo(true); assert.equal(await board(), first, tag + ' 第二次下場'); }
    await undo(true); assert.equal(await board(), start, tag); assert.equal(await ready(), false);
    assert.equal(await page.locator('.zone-card.call-target,.preview-flip-face.entering').count(), 0, tag + ' 提醒要清掉');
  }
  // 下場的確認可取消；確認中又有別的動作就不退。
  await seed({ ...BIG, autoArrangeMode: true }, 20); await down('court1'); const after = await board();
  await page.tap('#undoStepButton'); await page.locator('#modalMask.show').waitFor(); assert((await page.locator('#modalMessage').innerText()).includes('場地 1 下場')); if (shots) await page.screenshot({ path: shots + '/confirm.png' }); await page.tap('#modalCancelBtn'); assert.equal(await board(), after);
  await page.tap('#undoStepButton'); await page.locator('#modalMask.show').waitFor(); await act('p16', 'rest', null); await act('p0', 'court1', 3); const mixed = await board(); await page.tap('#modalOkBtn'); await page.waitForTimeout(100); assert.equal(await board(), mixed);
  // 上場、重組、隨機填滿。
  await seed(BIG, 20); await page.evaluate(() => { const a = window.__badmintonIpadV1; for (const id of ['p0', 'p1', 'p2', 'p3']) a.movePlayer(id, 'rest', null); a.render(); }); start = await board();
  await page.evaluate(() => { window.__badmintonIpadV1.nextUp('next1'); }); await page.waitForTimeout(150); await undo(true); assert.equal(await board(), start);
  await page.evaluate(() => { window.__badmintonIpadV1.randomFillCourts(); }); await page.waitForTimeout(100); if (await page.locator('#modalMask.show').count()) await page.tap('#modalOkBtn'); await undo(false); assert.equal(await board(), start);
  await page.evaluate(() => window.__badmintonIpadV1.regroupNextPlayers()); await undo(false); assert.equal(await board(), start);
  // 改名不影響回復；刪除、改場次、今日重新開始會清空步驟。
  await seed(BIG, 20); await act('p16', 'court1', 1); await page.evaluate(() => { const a = window.__badmintonIpadV1; a.selectPlayer('p16'); document.getElementById('renamePlayerInput').value = '新名字'; document.getElementById('renamePlayerBtn').click(); }); await page.waitForTimeout(100);
  assert.equal(await ready(), true); await undo(false); assert.deepEqual(await page.evaluate(() => { const p = window.__badmintonIpadV1.getState().players.find((x) => x.id === 'p16'); return [p.name, p.zone]; }), ['新名字', 'rest']);
  await act('p16', 'court1', 1); await page.evaluate(() => { window.__badmintonIpadV1.selectPlayer('p16'); document.getElementById('plusGameBtn').click(); }); assert.equal(await ready(), false);
  // 呼叫中退回：後面的名字不再念。
  await page.evaluate(() => { window.__said = []; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() { window.__cancelled = (window.__cancelled || 0) + 1; }, getVoices: () => [], speak(u) { window.__said.push(u.text); } } }); });
  await seed({ ...BIG, autoArrangeMode: true, autoCallEnabled: true, autoCallMode: 'browser' }, 20); await down('court1'); await undo(true); const said = await page.evaluate(() => window.__said.length); assert(said >= 1); await page.waitForTimeout(2200); assert.equal(await page.evaluate(() => window.__said.length), said);
  assert.deepEqual(t.errors, []); await t.context.close(); console.log('PASS undo rules');
}
async function looks(browser, viewport) {
  const t = await open(browser, '18_6', viewport), { page, seed } = t, tag = viewport.width > viewport.height ? 'l' : 'p';
  for (const [name, look] of [['float', { lookLayout: '', lookBar: '', lookSticker: '', lookCourt: '' }], ['big-bottom', BIG], ['big-side', { ...BIG, lookBar: 'side' }], ['split-bottom', { ...BIG, lookLayout: 'split' }]]) for (const helper of [false, true]) {
    await seed({ ...look, helperTextEnabled: helper }, 22); await page.evaluate(() => { const a = window.__badmintonIpadV1; a.movePlayer('p17', 'court1', 1); a.selectPlayer('p5'); a.render(); }); await page.waitForTimeout(350);
    const m = await page.evaluate(() => { const R = (e) => e.getBoundingClientRect(), g = R(document.getElementById('floatingGroup')), all = [...document.querySelectorAll('#floatingGroup .floating-button')].filter((e) => e.offsetParent || getComputedStyle(e).display !== 'none');
      const over = []; all.forEach((a, n) => all.slice(n + 1).forEach((c) => { const p = R(a), q = R(c); if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) over.push(a.id + '/' + c.id); }));
      const hit = (id) => { const e = document.getElementById(id), k = R(e); return e.offsetWidth && Math.min(k.right, g.right) - Math.max(k.left, g.left) > 1 && Math.min(k.bottom, g.bottom) - Math.max(k.top, g.top) > 1; }; if (document.documentElement.classList.contains('look-bar') && (hit('toast') || hit('selectedBanner'))) over.push('提示蓋住工具列');
      const tools = ['undoStepButton', 'speakerButton', 'prepareButton'].map((id) => { const e = document.getElementById(id), k = R(e), v = R(e.querySelector('svg')), t = e.querySelector('.quick-tool-text'), w = R(t); return { w: Math.round(k.width), h: Math.round(k.height), color: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor, icon: v.width, text: t.textContent, shown: w.width > 0, inside: v.left >= k.left && v.right <= k.right && v.top >= k.top && (!w.width || (w.left >= k.left && w.right <= k.right && w.bottom <= k.bottom && w.top >= v.bottom - 1)) }; });
      return { tools, cut: all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.id), over, screen: g.bottom <= innerHeight && g.right <= innerWidth }; });
    const at = tag + ' ' + name + ' ' + helper + ' ' + JSON.stringify(m); assert(m.screen && !m.over.length && !m.cut.length, at);
    assert.deepEqual(m.tools.map((x) => x.text), ['上一步', '重叫', '預備']);
    for (const x of m.tools) { assert(x.w >= 60 && x.h >= 56 && x.inside && x.shown === helper && x.icon >= (helper ? 32 : 42), at); for (const k of ['w', 'h', 'color', 'bg', 'icon']) assert.equal(x[k], m.tools[0][k], at); }
    if (shots) { await page.evaluate(() => { document.getElementById('toast').classList.remove('show'); }); await page.waitForTimeout(300); await page.screenshot({ path: shots + '/' + tag + '-' + name + (helper ? '-text' : '') + '.png' }); }
  }
  assert.deepEqual(t.errors, []); await t.context.close(); console.log('PASS undo button ' + tag);
}
(async () => {
  const browser = await chromium.launch();
  try {
    await Promise.all([rules(browser), looks(browser, { width: 1180, height: 820 }), looks(browser, { width: 820, height: 1180 }), (async () => {
      const t = await open(browser, '12_5_7', { width: 1024, height: 698 }); await t.seed({}, 20); assert.equal(await t.page.locator('#undoStepButton').count(), 0); assert.equal(await t.page.locator('#floatingGroup .floating-button').count(), 3); assert.deepEqual(t.errors, []); await t.context.close(); console.log('PASS legacy unchanged');
    })()]);
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

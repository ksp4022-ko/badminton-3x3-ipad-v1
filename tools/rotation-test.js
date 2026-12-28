// 自動排場拆組：用真正的下場流程跑多輪，檢查組合覆蓋、公平性與人數不遺失。
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const url = 'file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');
const UAS = {
  legacy: 'Mozilla/5.0 (iPad; CPU OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1',
  modern: 'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1'
};
const CASES = [
  { total: 9, courts: 2, nexts: 2, minPairs: 0.7, maxStay: 3, maxWait: 1, maxStreak: 5 },
  { total: 10, courts: 2, nexts: 2, minPairs: 0.8, maxStay: 2, maxWait: 1, maxStreak: 4 },
  { total: 11, courts: 2, nexts: 2, minPairs: 0.7, maxStay: 1, maxWait: 1, maxStreak: 2 },
  { total: 12, courts: 2, nexts: 2, minPairs: 0.85, maxStay: 1, maxWait: 2 },
  { total: 14, courts: 2, nexts: 2, minPairs: 0.6, maxStay: 0, maxWait: 3 },
  { total: 16, courts: 2, nexts: 3, minPairs: 0.65, maxStay: 0, maxWait: 3 },
  { total: 16, courts: 3, nexts: 3, minPairs: 0.6, maxStay: 1, maxWait: 2 }
];

async function run(browser, device, c) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 638 }, isMobile: true, hasTouch: true, userAgent: UAS[device] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__badmintonIpadV1);
  const r = await page.evaluate(async (c) => {
    const api = window.__badmintonIpadV1, st = api.getState();
    st.settings.courtCount = c.courts;
    st.settings['nextCount' + c.courts + 'x' + c.courts] = c.nexts;
    st.settings.autoArrangeMode = true;
    st.settings.rotateGroups = true;
    const zones = [];
    for (let i = 1; i <= c.courts; i++) zones.push('court' + i);
    for (let i = 1; i <= c.nexts; i++) zones.push('next' + i);
    st.players = Array.from({ length: c.total }, (_, i) => ({ id: 'p' + i, name: 'P' + i, games: 0, color: '#bfdbfe', zone: zones[Math.floor(i / 4)], slot: i % 4 + 1, sortOrder: i, isActive: true }));
    api.setState(st);
    const at = (z) => api.getState().players.filter((p) => p.zone === z).map((p) => p.id);
    const pairs = {}, streak = {}, wait = {};
    const out = { maxStay: 0, maxStreak: 0, maxWait: 0, splits: 0, bumped: [], bad: [] };
    for (let round = 0; round < 24; round++) {
      const court = 'court' + (round % c.courts + 1);
      const off = at(court), firm = at('next1'), promised = at('next2');
      const split = firm.length === 3 && promised.length === 1;
      if (split) out.splits++;
      off.forEach((a, i) => off.slice(i + 1).forEach((b) => { pairs[[a, b].sort().join('|')] = 1; }));
      const down = api.courtDown(court);
      (document.getElementById('modalOkBtn').__tapHandler || function(){ document.getElementById('modalOkBtn').click(); })(new Event('click', { cancelable: true }));
      await down;
      const on = at(court);
      if (firm.some((id) => !on.includes(id))) out.bumped.push(round);
      if (split && !at('next1').includes(promised[0])) out.bumped.push('promise ' + round);
      const stay = on.filter((id) => off.includes(id));
      out.maxStay = Math.max(out.maxStay, stay.length);
      const players = api.getState().players;
      players.forEach((p) => {
        streak[p.id] = stay.includes(p.id) ? (streak[p.id] || 0) + 1 : off.includes(p.id) ? 0 : streak[p.id] || 0;
        wait[p.id] = p.zone.startsWith('court') ? 0 : (wait[p.id] || 0) + 1;
        out.maxStreak = Math.max(out.maxStreak, streak[p.id]);
        out.maxWait = Math.max(out.maxWait, wait[p.id]);
      });
      const seats = players.map((p) => p.zone + '#' + p.slot);
      if (on.length !== 4 || players.some((p) => p.zone === 'rest') || new Set(seats).size !== c.total) out.bad.push(round + ':' + seats.join(','));
    }
    const games = api.getState().players.map((p) => p.games);
    out.gap = Math.max(...games) - Math.min(...games);
    out.pairs = Object.keys(pairs).length / (c.total * (c.total - 1) / 2);
    if (c.total - c.courts * 4 === 4) {
      out.label = getComputedStyle(document.querySelector('.slot.await-finisher'), '::after').content;
      // 有空場時，預備 1 的 3 人加預備 2 的 1 人一起上場。
      const st2 = api.getState(), group = at('next1').concat(at('next2')).sort().join();
      st2.players.forEach((p) => { if (p.zone === 'court1') { p.zone = 'rest'; p.slot = null; } });
      api.setState(st2);
      await api.nextUp('next1');
      out.manual = at('court1').sort().join() === group;
    }
    if (c.total - c.courts * 4 < 4) out.fillSlots = document.querySelectorAll('.slot.await-finisher').length;
    const reset = api.resetToday();
    (document.getElementById('modalOkBtn').__tapHandler || function(){ document.getElementById('modalOkBtn').click(); })(new Event('click', { cancelable: true }));
    await reset;
    out.cleared = Object.keys(api.getState().playedTogether).length === 0;
    return out;
  }, c);
  const label = `${device} ${c.total}人 ${c.courts}場`;
  console.log(label, JSON.stringify(r));
  assert.deepEqual(errors, [], label);
  assert.deepEqual(r.bad, [], label + ' seats');
  assert.deepEqual(r.bumped, [], label + ' nobody shown in next1 may be bumped');
  assert.equal(r.splits, c.total - c.courts * 4 === 4 ? 23 : 0, label + ' reserved lineup');
  assert(r.pairs >= c.minPairs, label + ' pair coverage');
  assert(r.maxStay <= c.maxStay && r.maxStreak <= (c.maxStreak || 1), label + ' back-to-back');
  assert(r.maxWait <= c.maxWait, label + ' wait');
  assert(r.gap <= 4, label + ' games gap');
  if (c.total - c.courts * 4 < 4) assert.equal(r.fillSlots, 4 - (c.total - c.courts * 4), label + ' open slots labelled');
  if (r.splits) { assert(r.manual, label + ' manual next up'); assert.equal(r.label, '"等下場補 1 人"', label); }
  assert(r.cleared, label + ' reset clears history');
  await context.close();
}

// 模式切換：自動排場維持整組遞補，三種模式可切換且會保存。
async function runModes(browser, device) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 638 }, isMobile: true, hasTouch: true, userAgent: UAS[device] });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => window.__badmintonIpadV1 && window.StatusAdmin && document.getElementById('statusArrangeMode'));
  const mode = () => page.evaluate(() => { const s = window.__badmintonIpadV1.getState().settings; return [s.freePlayMode, s.autoArrangeMode, s.rotateGroups]; });
  const pick = (value) => page.evaluate((v) => { const el = document.getElementById('statusArrangeMode'); el.value = v; el.onchange(); }, value);
  assert.deepEqual(await mode(), [false, true, false], device + ' default stays 自動排場');
  const groups = await page.evaluate(async () => {
    const api = window.__badmintonIpadV1, st = api.getState();
    st.settings.courtCount = 2; st.settings.nextCount2x2 = 2;
    st.players = Array.from({ length: 12 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, games: 0, color: '#bfdbfe', zone: ['court1', 'court2', 'next1'][i >> 2], slot: i % 4 + 1, sortOrder: i, isActive: true }));
    api.setState(st);
    window.__down = async (court) => { const d = api.courtDown(court); document.getElementById('modalOkBtn').__tapHandler(new Event('click', { cancelable: true })); await d; };
    window.__at = (z) => api.getState().players.filter((p) => p.zone === z).map((p) => p.id).sort().join();
    const seen = {};
    for (let i = 0; i < 6; i++) { await window.__down('court' + (i % 2 + 1)); ['court1', 'court2', 'next1'].forEach((z) => { seen[window.__at(z)] = 1; }); }
    return Object.keys(seen).length;
  });
  assert.equal(groups, 3, device + ' 自動排場 keeps whole groups');
  await pick('rotate');
  assert.deepEqual(await mode(), [false, true, true], device + ' rotate');
  await page.evaluate(() => window.__down('court1'));
  assert.deepEqual(await page.evaluate(() => [window.__at('next1').split(',').length, window.__at('next2').split(',').length]), [3, 1]);
  await page.reload();
  await page.waitForFunction(() => window.StatusAdmin && document.getElementById('statusArrangeMode'));
  assert.deepEqual(await mode(), [false, true, true], device + ' rotate persists');
  // 對戰組合：6 場自動排場 + 1 場輪換拆組，改名後顯示新名字，重新開始後清空。
  const history = await page.evaluate(() => {
    const api = window.__badmintonIpadV1, st = api.getState();
    st.gameLog.push({ action: 'renamePlayer', zone: 'rest', players: ['<b>新'], note: 'P0 → <b>新' });
    st.players.find((p) => p.id === 'p0').name = '<b>新';
    api.setState(st);
    document.getElementById('matchHistoryBtn').__tapHandler(new Event('click', { cancelable: true }));
    const box = document.querySelector('#modalExtra .match-history'), text = box.textContent;
    const out = { text, title: document.getElementById('modalTitle').textContent, rows: box.querySelectorAll('.match-history-row').length, bold: box.querySelectorAll('b').length, height: document.querySelector('.modal-card').getBoundingClientRect().height };
    document.getElementById('modalOkBtn').__tapHandler(new Event('click', { cancelable: true }));
    return out;
  });
  assert.equal(history.title, '本次對戰組合');
  assert(history.text.includes('已打完 7 場') && history.text.includes('已完成 18/66') && history.text.includes('<b>新') && !/P0(?!\d)/.test(history.text), device + ' history ' + history.text);
  assert.equal(history.rows, 2 + 7 + 12);
  assert.equal(history.bold, 0, 'names are escaped');
  assert(history.height <= 638, 'history dialog fits the screen');
  await pick('auto');
  assert.deepEqual(await mode(), [false, true, false], device + ' auto');
  assert.equal(await page.evaluate(() => window.__badmintonIpadV1.getState().players.filter((p) => p.zone === 'next1').length), 4, device + ' leaving rotate refills next1');
  assert.equal(await page.locator('.slot.await-finisher').count(), 0);
  await pick('free');
  assert.deepEqual(await mode(), [true, false, false], device + ' free');
  await context.close();
  console.log('PASS ' + device + ' arrange modes');
}

(async () => {
  const browser = await chromium.launch();
  try { for (const device of Object.keys(UAS)) { await runModes(browser, device); for (const c of CASES) await run(browser, device, c); } }
  finally { await browser.close(); }
  console.log('Rotation test passed.');
})().catch((e) => { console.error(e); process.exit(1); });

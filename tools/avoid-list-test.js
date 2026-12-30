// 2.15.0 分開排（輪換拆組）：不同人數都不同場、每場滿 4 人、不會一直等；手動優先；控制台設定。
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const ua = (v) => 'Mozilla/5.0 (iPad; CPU OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/' + v.split('_')[0] + '.0 Mobile/15E148 Safari/604.1';
async function open(browser, version, viewport, agent) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, userAgent: agent || ua(version), serviceWorkers: 'block' });
  const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html'); await page.waitForFunction(() => window.StatusAdmin);
  if (Number(version.split('_')[0]) > 12) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 32, bottom: 20 } }); }
  await page.evaluate(() => {
    const api = window.__badmintonIpadV1, s = api.getState(); s.settings.courtCount = 2; s.settings.nextCount2x2 = 2; s.settings.helperTextEnabled = false;
    s.players = Array.from({ length: 14 }, (_, i) => ({ id: 'p' + i, name: '球員' + i, games: i, color: '#bfdbfe', isActive: true, zone: i < 4 ? 'court1' : 'rest', slot: i < 4 ? i + 1 : null, sortOrder: i }));
    api.setState(s); api.render(); api.openPanel(); document.getElementById('adminPasswordInput').value = api.getState().settings.adminPassword; document.getElementById('adminLoginBtn').click();
  });
  return { context, page, errors };
}

const lab = () => { window.lab = {
  api: window.__badmintonIpadV1,
  setup(total, rules, extra) {
    const st = this.api.getState(), Z = ['court1', 'court2', 'next1', 'next2', 'next3', 'next4'];
    Object.assign(st.settings, { courtCount: 2, nextCount2x2: Math.min(4, Math.max(2, Math.ceil((total - 8) / 4))), autoArrangeMode: true, rotateGroups: true, freePlayMode: false, autoCallEnabled: false, avoidRules: rules }, extra || {}); st.playedTogether = {};
    // 開場：P0 在 1 號場，P1、P2 在 2 號場，其他人依序。
    const order = [0, 3, 4, 5, 1, 2, 6, 7].concat(Array.from({ length: total - 8 }, (_, i) => i + 8));
    st.players = order.map((id, k) => ({ id: 'p' + id, name: 'P' + id, games: 0, color: '#bfdbfe', zone: Z[k >> 2], slot: k % 4 + 1, sortOrder: k, isActive: true })); this.api.setState(st);
  },
  at(z) { return this.api.getState().players.filter((p) => p.zone === z).map((p) => p.id).sort(); },
  async press(d) { let done = false; d.then(() => { done = true; }); while (!done) { if (document.getElementById('modalMask').classList.contains('show')) document.getElementById('modalOkBtn').__tapHandler(new Event('click', { cancelable: true })); await new Promise((r) => { const m = new MessageChannel(); m.port1.onmessage = r; m.port2.postMessage(0); }); } },
  async sim(total, rules, rounds) {
    this.setup(total, rules); const o = { bad: 0, seats: 0, wait: 0 }; let w = 0;
    for (let i = 0; i < rounds; i++) { const c = 'court' + (i % 2 + 1); await this.press(this.api.courtDown(c)); const on = this.at(c), all = this.api.getState().players;
      if (on.length !== 4 || all.some((p) => p.zone === 'rest') || new Set(all.map((p) => p.zone + p.slot)).size !== total) o.seats++;
      rules.forEach((r) => { if (on.includes(r.name.toLowerCase()) && r.avoid.some((n) => on.includes(n.toLowerCase()))) o.bad++; });
      w = on.includes('p0') ? 0 : w + 1; o.wait = Math.max(o.wait, w); }
    const g = this.api.getState().players.map((p) => p.games); o.gap = Math.max(...g) - Math.min(...g); return o; } }; };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const browser = await chromium.launch(); const ONE = [{ name: 'P0', avoid: ['P1', 'P2'] }];
  const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
  try {
    await Promise.all([...[[9, 16], [10, 14], [11, 18], [12, 20]].map(async (sizes, i) => {
      const { context, page, errors } = await open(browser, i ? '18_6' : '12_5_7', { width: 1024, height: 768 }); await page.evaluate(lab);
      for (const n of sizes) { const r = await page.evaluate(([n, rules]) => window.lab.sim(n, rules, 40), [n, ONE]); const at = n + ' ' + JSON.stringify(r); assert(r.bad === 0 && r.seats === 0 && r.wait <= 10 && r.gap <= 5, at); console.log('PASS avoid ' + at); }
      if (sizes[0] === 12) { const r = await page.evaluate((rules) => window.lab.sim(16, rules, 40), ONE.concat({ name: 'P3', avoid: ['P6'] }, { name: 'P8', avoid: ['P9'] })); assert(r.bad === 0 && r.seats === 0, 'three rules ' + JSON.stringify(r)); console.log('PASS avoid three rules ' + JSON.stringify(r)); }
      assert.deepEqual(errors, []); await context.close();
    }), (async () => {
      const { context, page, errors } = await open(browser, '18_6', { width: 1180, height: 820 }); await page.evaluate(lab);
      const r = await page.evaluate(async (ONE) => { const L = window.lab, a = L.api, o = {};
        // 手動排在一起：照使用者的，標成不拆並整組上場。
        L.setup(16, ONE); a.movePlayer('p1', 'next1', 1); a.movePlayer('p0', 'next2', 1); a.movePlayer('p0', 'next1', 2); const g = L.at('next1').join(); o.together = g.includes('p0') && g.includes('p1'); await L.press(a.courtDown('court1')); o.manual = L.at('court1').join() === g;
        // 預備 1 有衝突：存名單時立刻換開，預備 1 仍滿 4 人。
        L.setup(16, []); const st = a.getState(), by = (id) => st.players.find((p) => p.id === id), sw = (x, y) => { const X = by(x), Y = by(y), t = [X.zone, X.slot]; X.zone = Y.zone; X.slot = Y.slot; Y.zone = t[0]; Y.slot = t[1]; }; sw('p0', 'p8'); sw('p1', 'p9'); a.setState(st); a.setAvoidRules(ONE); const n1 = L.at('next1'); o.relieved = n1.length === 4 && !n1.includes('p0') && n1.includes('p1');
        // 隨機填滿、重組避開；自動排場模式不套用。
        o.fill = 0; o.regroup = 0; for (let i = 0; i < 12; i++) { L.setup(16, ONE); const s2 = a.getState(); s2.players.forEach((p) => { p.zone = 'rest'; p.slot = null; }); a.setState(s2); await L.press(a.randomFillCourts()); const bad = () => ['court1', 'court2', 'next1', 'next2'].some((z) => { const x = L.at(z); return x.includes('p0') && (x.includes('p1') || x.includes('p2')); }); if (bad()) o.fill++; a.regroupNextPlayers(); if (bad()) o.regroup++; }
        o.norm = a.getState().settings.avoidRules; const s3 = a.getState(); s3.settings.avoidRules = [{ name: ' A ', avoid: ['A', 'B', 'B', ''] }, { name: 'A', avoid: ['C'] }, { name: 'Z', avoid: [] }, null]; a.setState(s3); o.clean = a.getState().settings.avoidRules; return o; }, ONE);
      // 改名後名單跟著改（擁有者與被避開的人都會換）。
      for (const [id, name] of [['p1', '小華'], ['p0', '阿明']]) {
        await page.evaluate((ONE) => { const a = window.__badmintonIpadV1; if (!a.getState().settings.avoidRules[0] || a.getState().settings.avoidRules[0].name === 'A') window.lab.setup(16, ONE); }, ONE);
        await page.evaluate(() => { const c = document.getElementById('closePanelBtn'); if (c) (c.__tapHandler || c.click).call(c, new Event('click', { cancelable: true })); });
        await page.locator('.player-chip[data-player-id="' + id + '"]:visible').first().click();
        await page.evaluate((name) => { document.getElementById('renamePlayerInput').value = name; const b = document.getElementById('renamePlayerBtn'); (b.__tapHandler || b.click).call(b, new Event('click', { cancelable: true })); }, name);
        assert.equal(await page.evaluate((id) => window.__badmintonIpadV1.getState().players.find((p) => p.id === id).name, id), name);
        await page.locator('.player-chip[data-player-id="' + id + '"]:visible').first().click(); // 再點一次取消選取
      }
      assert.deepEqual(await page.evaluate(() => window.__badmintonIpadV1.getState().settings.avoidRules), [{ name: '阿明', avoid: ['小華', 'P2'] }]);
      assert.deepEqual(r, { together: true, manual: true, relieved: true, fill: 0, regroup: 0, norm: ONE, clean: [{ name: 'A', avoid: ['B'] }] }); assert.deepEqual(errors, []); await context.close(); console.log('PASS avoid manual, fill, regroup, normalize');
    })(), (async () => {
      // ◆ 只標 2 人：盡量每場同場（改動前 14 人約 74% 落單）；同時設分開排時分開排優先。
      const { context, page, errors } = await open(browser, '18_6', { width: 1024, height: 768 }); await page.evaluate(lab);
      const r = await page.evaluate(async () => { const L = window.lab, o = { games: 0, lone: 0, clash: 0 };
        for (const rules of [[], [{ name: 'P0', avoid: ['P1'] }]]) for (let k = 0; k < 6; k++) { L.setup(14, rules); const st = L.api.getState(); st.players.forEach((p) => { p.marked = p.id === 'p0' || p.id === 'p1'; }); L.api.setState(st);
          for (let i = 0; i < 21; i++) { const c = 'court' + (i % 2 + 1); await L.press(L.api.courtDown(c)); const on = L.at(c), n = ['p0', 'p1'].filter((id) => on.includes(id)).length; if (rules.length) o.clash += n === 2 ? 1 : 0; else if (n && i > 3) { o.games++; o.lone += n === 1 ? 1 : 0; } } }
        return o; });
      assert(r.lone / r.games < 0.45 && r.clash === 0, 'marks ' + JSON.stringify(r)); assert.deepEqual(errors, []); await context.close(); console.log('PASS marks together ' + JSON.stringify(r));
    })(), ...[['18_6', 1180, 820], ['18_6', 820, 1180], ['18_6', 402, 874, PHONE], ['12_5_7', 1024, 768]].map(async ([v, width, height, agent]) => {
      const { context, page, errors } = await open(browser, v, { width, height }, agent), tag = v + ' ' + width, shot = (n) => process.argv[2] ? page.screenshot({ path: process.argv[2] + '/' + width + '-' + n + '.png' }) : null;
      assert.equal(await page.locator('#avoidBox').isVisible(), false, tag + ' hidden outside rotate');
      await page.evaluate(() => { const el = document.getElementById('statusArrangeMode'); el.value = 'rotate'; el.onchange(); }); await page.waitForFunction(() => document.getElementById('avoidBox').offsetParent);
      const rules = () => page.evaluate(() => window.__badmintonIpadV1.getState().settings.avoidRules), tap = (q) => page.locator(q).click();
      assert.equal(await page.locator('#avoidBody').isVisible(), false, tag + ' folded by default'); assert.equal(await page.locator('#avoidHead').textContent(), '參數設定未設定'); await tap('#avoidHead'); await tap('#avoidAddBtn'); assert.equal(await page.locator('#avoidSaveBtn').isDisabled(), true); await page.selectOption('#avoidOwnerSelect', '球員0');
      for (const n of ['球員1', '球員12']) await page.locator('.avoid-chip', { hasText: new RegExp('^' + n + '$') }).click();
      const m = await page.evaluate(() => { const b = document.getElementById('avoidBox').getBoundingClientRect(), body = document.querySelector('.panel-body'); return { small: [...document.querySelectorAll('#avoidBox button')].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 44).length, out: [...document.querySelectorAll('#avoidBox button')].filter((x) => x.offsetParent && x.getBoundingClientRect().right > b.right).length, wide: body.scrollWidth - body.clientWidth }; }); assert.deepEqual(m, { small: 0, out: 0, wide: 0 }, tag);
      await page.locator('#avoidBox').scrollIntoViewIfNeeded(); await page.waitForTimeout(process.argv[2] ? 2300 : 0); await shot('edit'); await tap('#avoidSaveBtn'); assert.deepEqual(await rules(), [{ name: '球員0', avoid: ['球員1', '球員12'] }]); await shot('list'); assert.equal(await page.locator('.avoid-count').textContent(), '已設定'); await tap('#avoidHead'); assert.equal(await page.locator('#avoidBody').isVisible(), false, tag + ' folds'); await shot('fold'); await tap('#avoidHead');
      // 排場畫面不出現；重開後還在。
      assert.equal(await page.locator('#appShell', { hasText: '分開排' }).count(), 0);
      await page.locator('.avoid-row button', { hasText: '修改' }).click(); await page.locator('.avoid-chip', { hasText: /^球員12$/ }).click(); await tap('#avoidSaveBtn'); assert.deepEqual(await rules(), [{ name: '球員0', avoid: ['球員1'] }]);
      await page.reload(); await page.waitForFunction(() => window.StatusAdmin); assert.deepEqual(await rules(), [{ name: '球員0', avoid: ['球員1'] }]); assert.equal(await page.evaluate(() => window.__badmintonIpadV1.getState().players.length), 14);
      await page.evaluate(() => { const a = window.__badmintonIpadV1; a.openPanel(); document.getElementById('adminPasswordInput').value = a.getState().settings.adminPassword; document.getElementById('adminLoginBtn').click(); }); assert.equal(await page.locator('#avoidBody').isVisible(), false, tag + ' folded after reload'); await tap('#avoidHead'); await page.locator('.avoid-remove').click(); assert.deepEqual(await rules(), []);
      assert.deepEqual(errors, [], tag); await context.close(); console.log('PASS avoid console ' + tag);
    })]);
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

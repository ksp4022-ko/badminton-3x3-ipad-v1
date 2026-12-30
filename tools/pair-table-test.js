// 2.16.0 本次對戰組合：同場次數交叉表、點名字看單人、場次紀錄分頁。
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


const tap = (page, q) => page.evaluate((q) => { const b = document.querySelector(q); b.__tapHandler ? b.__tapHandler(new Event('click', { cancelable: true })) : b.click(); }, q);
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const browser = await chromium.launch();
  const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
  try {
    await Promise.all([['18_6', 1180, 820, 14], ['18_6', 820, 1180, 20], ['18_6', 402, 874, 14, PHONE], ['18_6', 874, 402, 12, PHONE], ['12_5_7', 1024, 768, 12]].map(async ([v, width, height, total, agent]) => {
      const { context, page, errors } = await open(browser, v, { width, height }, agent), tag = v + ' ' + width;
      const shot = async (n) => { if (process.argv[2]) { await page.waitForTimeout(2300); await page.screenshot({ path: process.argv[2] + '/' + width + '-' + n + '.png' }); } };
      const truth = await page.evaluate(async ([total, PLAIN]) => {
        const a = window.__badmintonIpadV1, st = a.getState(), Z = ['court1', 'court2', 'next1', 'next2', 'next3'], count = {};
        Object.assign(st.settings, { courtCount: 2, nextCount2x2: 3, autoArrangeMode: true, rotateGroups: true, freePlayMode: false, autoCallEnabled: false, courtEntryAnimationEnabled: false }); st.playedTogether = {}; st.gameLog = [];
        const N = ['阿明', PLAIN ? '小華' : '<b>小華</b>', '小美', '阿傑', '柔伊', 'Christopher', '大衛', '佳佳', '阿德', '小安', 'Kevin', '婷婷', '阿國', '小林'];
        st.players = Array.from({ length: total }, (_, i) => ({ id: 'p' + i, name: N[i] || '球員' + i, games: 0, color: '#bfdbfe', zone: Z[i >> 2], slot: i % 4 + 1, sortOrder: i, isActive: true })); a.setState(st);
        for (let i = 0; i < 18; i++) { const c = 'court' + (i % 2 + 1), on = a.getState().players.filter((p) => p.zone === c).map((p) => p.id); on.forEach((x) => on.forEach((y) => { count[x + y] = (count[x + y] || 0) + 1; }));
          let done = false; a.courtDown(c).then(() => { done = true; }); while (!done) { if (document.getElementById('modalMask').classList.contains('show')) document.getElementById('modalOkBtn').__tapHandler(new Event('click', { cancelable: true })); await new Promise((r) => setTimeout(r, 0)); } }
        if (a.getState().gameLog.filter((l) => l.action === 'autoCourtDown' || l.action === 'courtDown').length !== 18) throw new Error('some court downs were refused');
        return a.getState().players.map((x) => a.getState().players.map((y) => x.id === y.id ? '' : String(count[x.id + y.id] || 0)));
      }, [total, !!process.argv[2]]);
      await tap(page, '#matchHistoryBtn');
      const grid = await page.evaluate(() => [...document.querySelectorAll('.pair-table tbody tr')].map((r) => [...r.querySelectorAll('td')].map((d) => d.textContent)));
      assert.deepEqual(grid, truth, tag + ' counts'); assert(grid.every((r, i) => r.every((x, j) => x === grid[j][i])), 'symmetric');
      assert.equal(await page.locator('.pair-table b').count(), 0, 'names escaped');
      const m = await page.evaluate(() => { const c = document.querySelector('.modal-card').getBoundingClientRect(), s = document.querySelector('.pair-scroll'), ok = document.getElementById('modalOkBtn').getBoundingClientRect(); s.scrollLeft = 200; s.scrollTop = 80; const sr = s.getBoundingClientRect(), th = document.querySelector('.pair-table tbody th').getBoundingClientRect(), hd = document.querySelectorAll('.pair-table thead th')[3].getBoundingClientRect(); const o = { inside: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight && ok.bottom <= innerHeight, left: Math.abs(th.left - sr.left) < 1, top: Math.abs(hd.top - sr.top) < 1, side: s.scrollLeft > 0 }; s.scrollLeft = s.scrollTop = 0; return o; });
      assert(m.inside && m.left && m.top, tag + JSON.stringify(m)); if (width === 1180) assert.equal(m.side, false, tag + ' 14 people fit without sideways scroll'); if (width === 1180) assert(await page.evaluate(() => { const s = document.querySelector('.pair-scroll'); return s.scrollHeight <= s.clientHeight + 1; }), '14 people fit in one landscape page');
      await shot('table');
      await page.locator('.pair-table tbody th button').first().click();
      const person = await page.evaluate(() => [...document.querySelectorAll('.pair-row span:last-child')].map((x) => parseInt(x.textContent, 10)));
      assert.deepEqual(person, truth[0].filter((x) => x !== '').map(Number).sort((a, b) => b - a), tag + ' person'); assert.equal(await page.locator('.pair-table').isVisible(), false); await shot('person');
      await page.locator('.pair-back').click(); assert(await page.locator('.pair-table').isVisible());
      await page.locator('[data-pair-tab="games"]').click(); assert(await page.locator('.match-history').isVisible()); assert((await page.locator('.match-history').textContent()).includes('已打完 18 場')); assert.equal(await page.locator('.pair-table').isVisible(), false); await shot('games');
      await tap(page, '#modalOkBtn'); await page.waitForFunction(() => !document.querySelector('.wide-card') && !document.querySelector('.pair-box'));
      const reset = page.evaluate(() => window.__badmintonIpadV1.resetToday()); await page.waitForFunction(() => document.getElementById('modalMask').classList.contains('show')); await tap(page, '#modalOkBtn'); await reset;
      await tap(page, '#matchHistoryBtn'); assert(await page.evaluate(() => [...document.querySelectorAll('.pair-table td')].every((d) => !d.textContent || d.textContent === '0')), tag + ' reset');
      assert.deepEqual(errors, [], tag); await context.close(); console.log('PASS pair table ' + tag + ' ' + total + '人');
    }));
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

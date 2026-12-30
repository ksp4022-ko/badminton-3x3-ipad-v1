// 2.12.0 左側選單控制台（新 iPad）：分類、按鈕位置、標題列不被壓扁、開關、已選球員；舊 iPad 維持上方分頁。
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const ua = (v) => 'Mozilla/5.0 (iPad; CPU OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/' + v.split('_')[0] + '.0 Mobile/15E148 Safari/604.1';
const PLACES = {
  today: ['previewGatheringBtn', 'statusArrangeMode', 'regroupNextBtn', 'randomFillBtn', 'matchHistoryBtn', 'resetTodayBtn'],
  roster: ['importV10Btn', 'updateTodayRosterBtn', 'exportBackupBtn', 'importBackupBtn', 'newPlayerInput', 'addPlayerBtn', 'newPlayerColorGrid', 'resetAllGamesBtn'],
  voice: ['previewVoiceToggle', 'previewAssetsToggle'],
  courts: ['use2x2Btn', 'use3x3Btn', 'use4x4Btn', 'nextCountMinBtn', 'court1LabelInput', 'saveCourtLabelsBtn'],
  look: ['playerNameScaleSelect', 'playerNameFontSelect', 'callEffectDurationSelect', 'callMarqueeSelect', 'courtEntryAnimationModuleSelect'],
  system: ['checkUpdateBtn', 'exportLogBtn', 'clearAllBtn'],
};
async function open(browser, version, viewport) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, userAgent: ua(version), serviceWorkers: 'block' });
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
const frame = (page) => page.evaluate(() => {
  const box = (q) => document.querySelector(q).getBoundingClientRect(), head = box('.panel-head'), back = box('.admin-back-btn'), bar = box('#selectedAdminBar'), body = document.querySelector('.panel-body');
  return { clear: back.bottom <= head.bottom + .5 && bar.top >= head.bottom, bar: bar.height, wide: body.scrollWidth - body.clientWidth, over: body.scrollHeight - body.clientHeight };
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const browser = await chromium.launch();
  try {
    await Promise.all([{ width: 820, height: 1180 }, { width: 1180, height: 820 }].map(async (viewport) => {
      const { context, page, errors } = await open(browser, '18_6', viewport), label = viewport.width + 'x' + viewport.height;
      assert.deepEqual(await page.locator('#sideMenu button').allInnerTexts(), ['聚會', '名單', '語音', '場地', '外觀', '系統']);
      assert.equal(await page.locator('#statusAdminTabs').isVisible(), false);
      for (const key of Object.keys(PLACES)) {
        await page.click('#sideMenu' + key);
        assert.equal(await page.locator('.side-page:visible').count(), 1); assert.equal(await page.locator('#sideMenu' + key).getAttribute('aria-current'), 'page');
        for (const id of PLACES[key]) assert.equal(await page.locator('#sidePage' + key + ' #' + id).isVisible(), true, label + ' ' + key + ' ' + id);
        assert.equal(await page.locator('#selectedAdminEmpty').isVisible(), true, '尚未選取球員每頁都在');
        const f = await frame(page); assert(f.clear, label + ' ' + key + ' 標題列被壓扁'); assert(f.wide <= 1, label + ' ' + key + ' 左右超出'); assert(f.over <= 1, label + ' ' + key + ' 需要滑動 ' + f.over);
        const cut = await page.evaluate(() => [...document.querySelectorAll('.side-page:not([hidden]) button:not(.color-swatch),.side-nav button')].filter((b) => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent)); assert.deepEqual(cut, [], label + ' ' + key + ' 文字被截');
      }
      // 開關：文字只有名稱，按下會改到原本的設定。
      const helper = page.locator('.status-toggle[data-setting-label="輔助文字"]'); await page.click('#sideMenusystem');
      assert.equal(await helper.innerText(), '輔助文字'); await helper.click(); assert.equal(await helper.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.evaluate(() => window.__badmintonIpadV1.getState().settings.helperTextEnabled), true); assert.equal(await helper.innerText(), '輔助文字');
      for (const name of ['視覺提醒', '上場動畫', '按住拖動貼紙', '手動移動動畫', '直屏管理員模式']) assert.equal(await page.locator('.side-page .status-toggle[data-setting-label="' + name + '"]').count(), 1, name);
      // 沒選人只有提示；選了人才出現修改工具，貼紙底色跟著走，取消後復原。
      await page.click('#sideMenuroster'); assert.equal(await page.locator('#deletePlayerBtn').isVisible(), false); assert.equal(await page.locator('[aria-label="新增球員"] #newPlayerColorGrid').count(), 1);
      await page.evaluate(() => window.__badmintonIpadV1.closePanel()); await page.click('.player-chip[data-player-id="p5"]'); await page.evaluate(() => window.__badmintonIpadV1.openPanel());
      for (const id of ['renamePlayerInput', 'renamePlayerBtn', 'markPlayerBtn', 'plusGameBtn', 'minusGameBtn', 'zeroPlayerBtn', 'deletePlayerBtn']) assert.equal(await page.locator('[aria-label="已選球員"] #' + id).isVisible(), true, id);
      await page.click('#plusGameBtn'); await page.click('[aria-label="已選球員"] .color-swatch:nth-child(4)');
      const p5 = await page.evaluate(() => window.__badmintonIpadV1.getState().players.find((p) => p.id === 'p5')); assert.equal(p5.games, 6); assert.notEqual(p5.color, '#bfdbfe');
      let f = await frame(page); assert(f.clear && f.over <= 1, label + ' 已選球員 ' + JSON.stringify(f));
      await page.click('#selectedAdminCancelBtn'); assert.equal(await page.locator('#deletePlayerBtn').isVisible(), false); assert.equal(await page.locator('[aria-label="新增球員"] #newPlayerColorGrid').count(), 1);
      // 換場地數後摘要會更新；舊入口仍可用。
      await page.click('#sideMenucourts'); await page.click('#use3x3Btn'); if (await page.locator('#modalMask.show').count()) await page.click('#modalOkBtn'); await page.click('#sideMenutoday'); await page.waitForFunction(() => document.getElementById('sideSummary').textContent.includes('14 人・3 面場'));
      await page.evaluate(() => window.StatusAdmin.showTab('players')); assert.equal(await page.locator('#sidePageroster').isVisible(), true);
      assert.deepEqual(errors, []); await context.close(); console.log('PASS side menu ' + label);
    }));
    const old = await open(browser, '12_5_7', { width: 1024, height: 698 });
    assert.equal(await old.page.locator('#sideMenu').count(), 0); assert.equal(await old.page.locator('#statusAdminTabs button').count(), 4); assert.equal(await old.page.locator('#statusAdminTabs').isVisible(), true);
    await old.page.click('#statusTabsettings'); await old.page.click('#statusSettingsettings'); assert.equal((await frame(old.page)).clear, true);
    assert.deepEqual(old.errors, []); await old.context.close(); console.log('PASS legacy tabs unchanged');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

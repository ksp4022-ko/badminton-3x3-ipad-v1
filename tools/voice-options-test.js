// 2.14.0 Edge 語音合成選項：後端用假資料；只在全部合成成功後切換，後端未更新時不存錯聲音。
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const ua = (v) => 'Mozilla/5.0 (iPad; CPU OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/' + v.split('_')[0] + '.0 Mobile/15E148 Safari/604.1';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const voiceTab = (page) => page.evaluate(() => (document.getElementById('sideMenuvoice') || [...document.querySelectorAll('#statusAdminTabs button')].find((x) => x.textContent === '語音')).click());
async function open(browser, version, viewport, agent) {
  const context = await browser.newContext({ viewport, isMobile: agent !== DESKTOP, hasTouch: agent !== DESKTOP, userAgent: agent || ua(version), serviceWorkers: 'block' });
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

const mp3 = fs.readFileSync(path.join(root, 'voice-poc/zh-TW-HsiaoChenNeural/rou-yi.mp3'));
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-expose-headers': 'x-voice-spec' };
async function backend(page) {
  const b = { calls: [], mode: 'new', failText: '', limit: 0 };
  await page.route('**/api/voice/generate', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(route.request().postData()); b.calls.push(body);
    if (b.limit > 0) { b.limit -= 1; return route.fulfill({ status: 429, headers: cors, contentType: 'application/json', body: '{}' }); }
    if (body.text === b.failText) return route.fulfill({ status: 502, headers: cors, contentType: 'application/json', body: '{}' });
    const headers = Object.assign({}, cors);
    if (b.mode === 'new') headers['x-voice-spec'] = [body.voice || (body.language === 'en-US' ? 'en-US-AnaNeural' : 'zh-TW-HsiaoChenNeural'), body.rate || (body.language === 'en-US' ? '-35%' : '+0%'), body.pitch || '+0Hz'].join('|');
    return route.fulfill({ status: 200, headers, contentType: 'audio/mpeg', body: mp3 });
  });
  return b;
}
const note = (page) => page.locator('#voiceSynthNote').innerText();
const saved = (page) => page.evaluate(() => { const s = window.__badmintonIpadV1.getState().settings; return window.__badmintonIpadV1.normalizeVoiceSynth(s.voiceSynth); });
const check = (page) => page.evaluate(async () => { const a = window.__badmintonIpadV1, d = a.requiredLocalVoiceAssetsForToday(), c = await a.localVoiceCheck(d); return { total: d.length, missing: c.missing.length, keys: d.map((x) => x.key) }; });
const count = (page) => page.evaluate(async () => (await window.__badmintonIpadV1.localVoiceGetAll()).length);
const apply = async (page) => { await page.click('#voiceSynthApply'); await page.waitForFunction(() => !/處理中/.test(document.getElementById('voiceSynthApply').textContent), null, { timeout: 30000 }); };
const pick = (page, id) => page.click('[data-synth="' + id + '"]');
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    await Promise.all([(async () => {
      const { context, page, errors } = await open(browser, '18_6', { width: 1180, height: 820 }), b = await backend(page);
      await page.evaluate(() => { const a = window.__badmintonIpadV1, s = a.getState(); s.players[0].name = 'Chris'; a.setState(s); a.render(); });
      await page.click('#sideMenuvoice');
      // 原設定：請求內容與 key 都和舊版相同。
      const old = await check(page); assert(old.keys.includes('local-voice-v1|player|en-US|en-US-AnaNeural|-35%|Chris')); assert(old.keys.includes('local-voice-v1|court|zh-TW|zh-TW-HsiaoChenNeural|default|請到1號場'));
      b.mode = 'old'; await page.evaluate(() => window.__badmintonIpadV1.generateMissingVoiceAssets()); assert.equal((await check(page)).missing, 0); assert(b.calls.every((c) => Object.keys(c).join() === 'text,language')); const base = await count(page);
      assert.equal(await page.locator('#voiceSynthApply').isDisabled(), true);
      // 後端還沒更新：試聽、套用都不可存入或切換。
      await pick(page, 'zhVoice:yunzhe'); await pick(page, 'pitch:low'); assert.equal(await page.locator('#voiceSynthApply').isDisabled(), false);
      await page.click('#voiceSynthPreviewZh'); await page.waitForFunction(() => /還沒更新/.test(document.getElementById('voiceSynthNote').textContent));
      await apply(page); assert.match(await note(page), /還沒更新/); assert.equal(await count(page), base); assert.equal((await saved(page)).zhVoice, 'xiaozhen'); assert.equal((await check(page)).missing, 0);
      // 試聽：只合成一句，不切換；再聽一次不重做。
      b.mode = 'new'; b.calls.length = 0; await page.click('#voiceSynthPreviewZh'); await page.waitForFunction(() => /^試聽：請到1號場/.test(document.getElementById('voiceSynthNote').textContent));
      assert.deepEqual(b.calls, [{ text: '請到1號場', language: 'zh-TW', voice: 'zh-TW-YunJheNeural', rate: '+0%', pitch: '-20Hz' }]);
      await page.click('#voiceSynthPreviewZh'); await page.waitForTimeout(200); assert.equal(b.calls.length, 1); assert.equal((await saved(page)).zhVoice, 'xiaozhen');
      // 其中一句失敗：維持原聲音；重按只補缺少的。
      b.failText = '球員5'; await apply(page); assert.match(await note(page), /沒有合成成功[\s\S]*球員5/); assert.equal((await saved(page)).zhVoice, 'xiaozhen'); assert.equal((await check(page)).missing, 0);
      b.failText = ''; b.calls.length = 0; b.limit = 1; await apply(page); assert.match(await note(page), /已換成新的聲音/); assert.deepEqual(b.calls.map((c) => c.text), ['球員5', '球員5']);
      const now = await check(page); assert.equal(now.missing, 0); assert(now.keys.includes('local-voice-v1|player|en-US|en-US-AnaNeural|-35%|-20Hz|Chris')); assert.equal(await page.locator('#voiceSynthApply').isDisabled(), true);
      // 換回原本的聲音不必重做；重新開啟後設定還在。
      b.calls.length = 0; await pick(page, 'zhVoice:xiaozhen'); await pick(page, 'pitch:normal'); await apply(page); assert.equal(b.calls.length, 0); assert.deepEqual((await check(page)).keys, old.keys);
      await pick(page, 'enVoice:guy'); await pick(page, 'enRate:fast'); await apply(page); assert.deepEqual(b.calls, [{ text: 'Chris', language: 'en-US', voice: 'en-US-GuyNeural', rate: '-15%', pitch: '+0Hz' }]);
      await page.reload(); await page.waitForFunction(() => window.StatusAdmin); assert.equal((await saved(page)).enVoice, 'guy'); assert.equal(await page.evaluate(() => window.__badmintonIpadV1.getState().players.length), 14);
      assert.equal(await page.evaluate(() => window.__badmintonIpadV1.normalizeVoiceSynth({ zhVoice: 'x', pitch: 3 }).zhVoice), 'xiaozhen');
      assert.deepEqual(errors, []); await context.close(); console.log('PASS voice options flow');
    })(), ...[[820, 1180], [1180, 820], [402, 874, PHONE], [375, 667, PHONE], [874, 402, PHONE], [1440, 900, DESKTOP]].map(async ([width, height, agent]) => {
      const viewport = { width, height };
      const { context, page, errors } = await open(browser, '18_6', viewport, agent); await voiceTab(page);
      if (process.argv[2]) { await pick(page, 'zhVoice:yunzhe'); await page.waitForTimeout(2600); await page.locator('.side-synth').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.argv[2] + '/voice-' + width + '.png' }); }
      const m = await page.evaluate(() => { const card = document.querySelector('.side-synth'), c = card.getBoundingClientRect(), bs = [...card.querySelectorAll('button')], body = document.querySelector('.panel-body'); return { n: bs.length, small: bs.filter((x) => x.getBoundingClientRect().height < 44).map((x) => x.textContent), cut: bs.filter((x) => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > c.right).map((x) => x.textContent), wide: body.scrollWidth - body.clientWidth }; });
      assert.deepEqual(m, { n: 19, small: [], cut: [], wide: 0 });
      if (agent) { // 手機、電腦：實際套用一次，重開後仍在。
        const b = await backend(page); await pick(page, 'zhVoice:yunzhe'); await apply(page); assert.match(await note(page), /已換成新的聲音/); assert(b.calls.length > 1 && b.calls.filter((c) => c.language === 'zh-TW').every((c) => c.voice === 'zh-TW-YunJheNeural'));
        assert.equal((await check(page)).missing, 0); await page.reload(); await page.waitForFunction(() => window.StatusAdmin); assert.equal((await saved(page)).zhVoice, 'yunzhe');
      }
      assert.deepEqual(errors, []); await context.close(); console.log('PASS voice options layout ' + width);
    }), (async () => {
      const { context, page, errors } = await open(browser, '12_5_7', { width: 1024, height: 768 }); assert.equal(await page.locator('.side-synth').count(), 0);
      await page.evaluate(() => { const a = window.__badmintonIpadV1, s = a.getState(); s.settings.voiceSynth = { zhVoice: 'yunzhe', pitch: 'low' }; a.setState(s); }); assert((await check(page)).keys.every((k) => /HsiaoChenNeural\|default\||AnaNeural\|-35%\|/.test(k)));
      assert.deepEqual(errors, []); await context.close(); console.log('PASS legacy voice unchanged');
    })()]);
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });

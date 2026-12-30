const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('index.html', 'utf8');
const scriptMatches = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g));
if (!scriptMatches.length) throw new Error('script not found');
const mainScript = scriptMatches[scriptMatches.length - 1][1];

function assert(name, condition) {
  if (!condition) throw new Error('FAIL: ' + name);
  console.log('OK: ' + name);
}

class FakeClassList {
  constructor(owner) {
    this.owner = owner;
    this.items = new Set();
  }
  add(name) {
    this.items.add(name);
    this.owner.className = Array.from(this.items).join(' ');
  }
  remove(name) {
    this.items.delete(name);
    this.owner.className = Array.from(this.items).join(' ');
  }
  contains(name) {
    return this.items.has(name);
  }
  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.items.has(name) : !!force;
    if (shouldAdd) this.add(name);
    else this.remove(name);
    return shouldAdd;
  }
}

class FakeElement {
  constructor(tagName, documentRef) {
    this.tagName = tagName || 'div';
    this.documentRef = documentRef || null;
    this.id = '';
    this.parentNode = null;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.style = { setProperty(name, value) { this[name] = String(value); } };
    this.className = '';
    this.classList = new FakeClassList(this);
    this.value = '';
    this.textContent = '';
    this.offsetWidth = 64;
    this.offsetHeight = 64;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'id') {
      this.id = String(value);
      if (this.documentRef) this.documentRef.elements[this.id] = this;
    }
    if (name === 'class') {
      String(value).split(/\s+/).filter(Boolean).forEach((item) => this.classList.add(item));
    }
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }
  addEventListener(type, handler) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(handler);
  }
  dispatchEvent(event) {
    event.target = event.target || this;
    const list = this.listeners[event.type] || [];
    list.slice().forEach((handler) => handler(event));
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild(child) {
    this.children = this.children.filter((item) => item !== child);
    child.parentNode = null;
    return child;
  }
  focus() {}
  select() {}
  click() {
    this.dispatchEvent({ type: 'click', target: this, cancelable: true, preventDefault() {}, stopPropagation() {} });
  }
  getBoundingClientRect() {
    return { left: 12, top: 120, width: this.offsetWidth, height: this.offsetHeight };
  }
  set innerHTML(value) {
    this._innerHTML = String(value || '');
    if (!this.documentRef) return;
    const idRegex = /id="([^"]+)"/g;
    let match;
    while ((match = idRegex.exec(this._innerHTML))) {
      this.documentRef.getElementById(match[1]);
    }
  }
  get innerHTML() {
    return this._innerHTML || '';
  }
}

class FakeDocument {
  constructor() {
    this.elements = {};
    this.body = this.getElementById('body');
    this.documentElement = this.getElementById('html');
    this.listeners = {};
  }
  getElementById(id) {
    if (!this.elements[id]) {
      const el = new FakeElement('div', this);
      el.id = id;
      el.setAttribute('id', id);
      this.elements[id] = el;
    }
    return this.elements[id];
  }
  createElement(tagName) {
    return new FakeElement(tagName, this);
  }
  querySelectorAll() {
    return [];
  }
  addEventListener(type, handler) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(handler);
  }
}

function createContext() {
  const document = new FakeDocument();
  const idRegex = /id="([^"]+)"/g;
  let match;
  while ((match = idRegex.exec(html))) document.getElementById(match[1]);

  const store = {};
  const sessionStore = {};
  const context = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    JSON,
    Number,
    String,
    Array,
    Object,
    Error,
    Promise,
    document,
    location: { search: '?debug=1' },
    navigator: {
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1',
      onLine: true,
      serviceWorker: { register() { return Promise.resolve(); } }
    },
    localStorage: {
      getItem(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
      setItem(key, value) { store[key] = String(value); },
      removeItem(key) { delete store[key]; }
    },
    sessionStorage: {
      getItem(key) { return Object.prototype.hasOwnProperty.call(sessionStore, key) ? sessionStore[key] : null; },
      setItem(key, value) { sessionStore[key] = String(value); },
      removeItem(key) { delete sessionStore[key]; }
    },
    window: null,
    __voices: [],
    __spokenUtterances: [],
    __speechCancelCount: 0,
    __playedAudio: [],
    __audioOk: {},
    __audioCreated: [],
    speechSynthesis: null,
    SpeechSynthesisUtterance: function SpeechSynthesisUtterance(text) { this.text = text; },
    Blob: function Blob(parts, options) { this.parts = parts; this.options = options; this.size = (parts || []).reduce((total, part) => total + String(part).length, 0); },
    URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} }
  };
  context.speechSynthesis = {
    cancel() {
      context.__speechCancelCount += 1;
    },
    speak(utter) {
      context.__spokenUtterances.push({
        text: utter.text,
        lang: utter.lang,
        rate: utter.rate,
        pitch: utter.pitch,
        voiceName: utter.voice ? utter.voice.name : null,
        voiceLang: utter.voice ? utter.voice.lang : null
      });
      setTimeout(() => {
        if (typeof utter.onend === 'function') utter.onend({ type: 'end' });
      }, 0);
    },
    getVoices() {
      return context.__voices;
    }
  };
  context.fetch = function fetch(url, options) {
    context.__lastFetchUrl = url;
    context.__lastFetchOptions = options || {};
    return Promise.resolve({
      ok: context.__fetchOk !== false,
      status: context.__fetchStatus || 200,
      headers: { get(name) { return String(name).toLowerCase() === 'content-type' ? (context.__fetchContentType || 'application/json') : ''; } },
      json() {
        return Promise.resolve(context.__fetchData || { ok: true });
      },
      blob() {
        return Promise.resolve(context.__fetchBlob || new context.Blob(['mp3'], { type: 'audio/mpeg' }));
      }
    });
  };
  context.window = context;
  context.window.innerWidth = 768;
  context.window.innerHeight = 922;
  context.window.addEventListener = function () {};
  context.document.execCommand = function () { return true; };
  return context;
}

function installFakeAudio(context) {
  context.Audio = function Audio(src) {
    this.src = src;
    this.preload = '';
    this.readyState = 0;
    this.oncanplaythrough = null;
    this.oncanplay = null;
    this.onloadeddata = null;
    this.onended = null;
    this.onerror = null;
    this.onplay = null;
    this.onplaying = null;
    context.__audioCreated.push(src);
    this.load = function () {
      setTimeout(() => {
        if (context.__audioOk[src]) {
          this.readyState = 2;
          if (typeof this.onloadeddata === 'function') this.onloadeddata({ type: 'loadeddata' });
        } else if (typeof this.onerror === 'function') {
          this.onerror({ type: 'error' });
        }
      }, 0);
    };
    this.play = function () {
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          if (context.__audioOk[src]) {
            context.__playedAudio.push(src);
            if (typeof this.onplay === 'function') this.onplay({ type: 'play' });
            if (typeof this.onplaying === 'function') this.onplaying({ type: 'playing' });
            if (typeof this.onended === 'function') this.onended({ type: 'ended' });
            resolve();
          } else {
            if (typeof this.onerror === 'function') this.onerror({ type: 'error' });
            reject(new Error('audio failed'));
          }
        }, 0);
      });
    };
    this.pause = function () {};
  };
}

function player(id, name, zone, slot, games) {
  return {
    id,
    name,
    zone,
    slot: slot == null ? null : slot,
    games: games || 0,
    color: '#bfdbfe',
    sortOrder: Number(id.replace(/\D/g, '')) || 1,
    isActive: true,
    createdAt: '2026-07-12T00:00:00.000Z',
    updatedAt: '2026-07-12T00:00:00.000Z'
  };
}

function baseState(players, extraSettings) {
  return {
    players,
    settings: Object.assign({
      courtCount: 3,
      nextCount: 3,
      nextCount2x2: 2,
      nextCount3x3: 3,
      playersPerCourt: 4,
      adminPassword: '1111',
      freePlayMode: true,
      autoArrangeMode: false,
      autoCallEnabled: false,
      voiceRate: 'normal',
      voicePitch: 'normal',
      voiceLang: 'zh-TW-first',
      zhVoiceId: '',
      enVoiceId: '',
      lastCallPlayers: [],
      lastCallCourt: null,
      floating: { side: 'left', y: 0.45 },
      collapsedSections: []
    }, extraSettings || {}),
    gameLog: []
  };
}

function eventFor(target) {
  return {
    type: 'touchend',
    target,
    cancelable: true,
    preventDefault() {},
    stopPropagation() {}
  };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, label) {
  return Promise.race([
    promise,
    wait(1000).then(() => {
      throw new Error('TIMEOUT: ' + label);
    })
  ]);
}

async function seedLocalVoices(api, descs, overrides) {
  const specs = overrides || {};
  for (const desc of descs) {
    await api.localVoicePut(Object.assign({}, desc, specs[desc.spokenText] || {}, {
      blob: new Blob(['mp3'], { type: 'audio/mpeg' }),
      createdAt: '2026-07-12T00:00:00.000Z'
    }));
  }
}

async function testLegacyUnlockedPlayback(){
  const silence = Buffer.from(html.match(/LEGACY_AUDIO_SILENCE = 'data:audio\/wav;base64,([^']+)'/)[1],'base64');
  assert('legacy unlock silence is a complete valid WAV',silence.toString('ascii',0,4)==='RIFF' && silence.length===silence.readUInt32LE(4)+8 && silence.length===silence.readUInt32LE(40)+44);
  const legacy = createContext();
  const instances = [];
  const played = [];
  legacy.Audio = function(){
    instances.push(this);
    this.src = '';
    this.readyState = 0;
    this.unlocked = false;
    this.pause = function(){};
    this.load = function(){
      setTimeout(()=>{this.readyState=2;if(this.onloadeddata)this.onloadeddata();},0);
    };
    this.play = function(){
      if(this.src.indexOf('data:audio/wav')===0){this.unlocked=true;return Promise.resolve();}
      if(!this.unlocked){const error=new Error('gesture required');error.name='NotAllowedError';return Promise.reject(error);}
      const source=this.src;
      return new Promise(resolve=>setTimeout(()=>{
        played.push(source);
        if(this.onplaying)this.onplaying();
        if(this.onended)this.onended();
        resolve();
      },0));
    };
  };
  vm.createContext(legacy);
  vm.runInContext(mainScript,legacy);
  legacy.document.documentElement.classList.add('legacyIpad');
  const api=legacy.window.__badmintonIpadV1;
  api.setState(baseState([player('legacy-voice','Chris','rest',null)],{autoCallMode:'edge',autoCallEnabled:true}));
  await seedLocalVoices(api,api.requiredLocalVoiceAssetsForToday());
  api.unlockLegacyVoiceAudio();
  await wait(0);
  api.callPlayers(['Chris','Chris'],'court1');
  await wait(500);
  assert('legacy asynchronous local playback uses gesture-unlocked elements',played.length===3 && instances.length===2);
  assert('legacy Edge local playback never uses Browser voice',legacy.__spokenUtterances.length===0);
  api.repeatLastCall();
  await wait(500);
  assert('legacy replay reuses same unlocked player',played.length===6 && instances.length===2);
}

async function run() {
  await testLegacyUnlockedPlayback();
  const context = createContext();
  vm.createContext(context);
  vm.runInContext(mainScript, context);
  const api = context.window.__badmintonIpadV1;
  assert('debug api exposed', !!api);
  const regroupPlayers = [player('r1','A','next1',1,3),player('r2','B','next1',3,2),player('r3','C','next2',2,1),player('r4','D','court1',1,4),player('r5','E','rest',null,5)];
  api.setState(baseState(regroupPlayers));
  const regroupBefore = api.getState();
  api.tap('regroupNextBtn');
  const regroupAfter = api.getState();
  assert('regroup changes combination rather than positions only', regroupAfter.players.find(p=>p.id==='r3').zone==='next1');
  assert('regroup preserves occupied slots and holes', JSON.stringify(regroupAfter.players.filter(p=>p.zone.startsWith('next')).map(p=>[p.zone,p.slot]).sort())===JSON.stringify(regroupBefore.players.filter(p=>p.zone.startsWith('next')).map(p=>[p.zone,p.slot]).sort()));
  assert('regroup preserves games colors and non-Next players', regroupAfter.players.every(p=>{const old=regroupBefore.players.find(o=>o.id===p.id);return p.games===old.games && p.color===old.color && (old.zone.startsWith('next') || JSON.stringify(p)===JSON.stringify(old));}));
  api.tap('undoRegroupNextBtn');
  assert('regroup undo restores exact players', JSON.stringify(api.getState().players)===JSON.stringify(regroupBefore.players));
  api.tap('regroupNextBtn');
  const changed=api.getState();changed.players.find(p=>p.id==='r1').zone='rest';changed.players.find(p=>p.id==='r1').slot=null;
  api.setState(changed);
  api.tap('undoRegroupNextBtn');
  assert('movement invalidates regroup undo', api.getState().players.find(p=>p.id==='r1').zone==='rest');
  api.setState(baseState([player('s1','A','next1',1),player('s2','B','next2',1)]));
  api.tap('regroupNextBtn');
  assert('single-player groups cannot fake new combinations', api.getState().players.find(p=>p.id==='s1').zone==='next1');

  ['1', '2', '3', '4', '5', 'A', 'B', 'C'].forEach((label) => {
    api.setState(baseState([], { courtLabels: { court1: label, court2: '2', court3: '3' } }));
    assert('court label accepts ' + label, api.courtLabel('court1') === label);
  });
  api.setState(baseState([], { courtLabels: { court1: 'A', court2: 'B', court3: 'C' } }));
  assert('court labels do not add formal courts', (context.document.getElementById('courtRow').innerHTML.match(/data-zone-card="court/g) || []).length === 3);
  assert('court frame reads custom label without prefix', context.document.getElementById('courtRow').innerHTML.indexOf('class="zone-title">A</div>') >= 0);
  assert('court voice reads court label', api.courtVoiceText('court2') === '請到B號場');
  context.document.getElementById('court1LabelInput').value = '5';
  context.document.getElementById('court2LabelInput').value = 'A';
  context.document.getElementById('court3LabelInput').value = 'C';
  api.tap('saveCourtLabelsBtn');
  assert('admin saves court labels', api.getState().settings.courtLabels.court1 === '5' && api.getState().settings.courtLabels.court2 === 'A');
  api.setState(baseState([], { courtCount: 2, courtLabels: { court1: '1', court2: '2', court3: 'C' } }));
  assert('2x2 court label layout hides third label without clearing value', context.document.getElementById('court3LabelWrap').classList.contains('court-label-hidden') && context.document.getElementById('court3LabelInput').value === 'C');
  api.setState(baseState([], { courtCount: 3, courtLabels: { court1: '1', court2: '2', court3: 'C' } }));
  assert('3x3 court label layout restores third label in left second row', !context.document.getElementById('court3LabelWrap').classList.contains('court-label-hidden') && context.document.getElementById('court3LabelInput').value === 'C');

  api.setState(baseState([]));
  await api.setCourtMode(4);
  assert('four court mode has exactly four courts', (context.document.getElementById('courtRow').innerHTML.match(/data-zone-card="court/g) || []).length === 4);
  assert('fourth court label and voice are available', api.courtLabel('court4') === '4' && api.courtVoiceText('court4') === '請到4號場');
  assert('fourth court included in required local assets', api.requiredLocalVoiceAssetsForToday().some(asset => asset.spokenText === '請到4號場'));
  await api.setNextCount(5);
  assert('four court next count stored independently', api.getState().settings.nextCount4x4 === 5);
  await api.setCourtMode(3);
  assert('three court count remains separate', api.getState().settings.nextCount3x3 === 3);
  const retained = [player('keep-court','Court','court1',1),player('keep-next','Next','next4',2),player('keep-rest','Rest','rest',null)];
  retained[0].games=7;
  api.setState(baseState(retained,{courtCount:3,nextCount3x3:4,autoCallMode:'off',autoCallEnabled:false}));
  const playersBefore = JSON.stringify(api.getState().players);
  const speechBefore = context.__spokenUtterances.length;
  await api.setCourtMode(4);
  assert('increasing occupied courts preserves all player metadata',JSON.stringify(api.getState().players)===playersBefore);
  assert('increasing courts preserves current next count',api.getState().settings.nextCount4x4===4);
  assert('court switch does not speak',context.__spokenUtterances.length===speechBefore);
  await api.setCourtMode(3);
  assert('empty removed court allows decrease with occupied retained courts',api.getState().settings.courtCount===3 && JSON.stringify(api.getState().players)===playersBefore);
  api.setState(baseState([player('blocked-four','Fourth','court4',1)],{courtCount:4}));
  const blockedCourt = api.setCourtMode(3);
  api.tap('modalOkBtn'); await blockedCourt;
  assert('occupied removed court blocks decrease',api.getState().settings.courtCount===4 && api.getState().players[0].zone==='court4');
  api.setState(baseState([player('blocked-next','Next','next5',1)],{courtCount:4,nextCount4x4:5,nextCount3x3:3}));
  const blockedHiddenNext = api.setCourtMode(3);
  api.tap('modalOkBtn'); await blockedHiddenNext;
  assert('occupied removed next blocks decrease',api.getState().settings.courtCount===4 && api.getState().players[0].zone==='next5');
  api.setState(baseState([player('four-next','第四場球員','next1',1)], {courtCount:4,autoCallEnabled:false}));
  await api.autoNextUpToCourt('next1','court4',true);
  assert('existing auto next flow fills fourth court', api.getState().players[0].zone === 'court4' && api.getState().players[0].slot === 1);
  api.setState(baseState([]));
  await api.setNextCount(5);
  assert('modern 3x3 next count can increase to five', api.getState().settings.nextCount3x3 === 5 && (context.document.getElementById('nextRow').innerHTML.match(/data-zone-card="next/g) || []).length === 5);
  assert('modern board shows rest area after next zones', (context.document.getElementById('nextRow').innerHTML.match(/data-zone-card="rest"/g) || []).length === 1);
  await api.setCourtMode(2);
  await api.setNextCount(4);
  assert('modern 2x2 next count can increase to four', api.getState().settings.nextCount2x2 === 4 && (context.document.getElementById('nextRow').innerHTML.match(/data-zone-card="next/g) || []).length === 4);
  await api.setCourtMode(3);
  assert('next count is remembered separately per mode', api.getState().settings.nextCount3x3 === 5 && (context.document.getElementById('nextRow').innerHTML.match(/data-zone-card="next/g) || []).length === 5);
  api.setState(baseState([player('rest1', '休息A', 'rest', null), player('rest2', '休息B', 'rest', null)]));
  assert('modern board rest area reserves drop spaces', (context.document.getElementById('nextRow').innerHTML.match(/rest-board-space/g) || []).length === 2);

  api.setState(baseState([player('busy1', 'Busy', 'court1', 1)], { nextCount3x3: 3 }));
  const blockedNextCount = api.setNextCount(5);
  api.tap('modalOkBtn');
  await blockedNextCount;
  assert('next count change requires empty board', api.getState().settings.nextCount3x3 === 3);

  const legacyNextContext = createContext();
  vm.createContext(legacyNextContext);
  vm.runInContext(mainScript, legacyNextContext);
  legacyNextContext.document.documentElement.classList.add('legacyIpad');
  const legacyNextApi = legacyNextContext.window.__badmintonIpadV1;
  legacyNextApi.setState(baseState([], { nextCount3x3: 5 }));
  assert('legacy iPad shows the chosen next count', (legacyNextContext.document.getElementById('nextRow').innerHTML.match(/data-zone-card="next/g) || []).length === 5);
  assert('legacy rest area is available with empty drop spaces',legacyNextContext.document.getElementById('nextRow').innerHTML.includes('data-zone-card="rest"') && (legacyNextContext.document.getElementById('nextRow').innerHTML.match(/rest-board-space/g)||[]).length===2);

  context.__voices = [
    { name: 'Taiwan Local', lang: 'zh-TW', localService: true },
    { name: 'US Local', lang: 'en-US', localService: true },
    { name: 'Mandarin Backup', lang: 'zh-CN', localService: false },
    { name: 'English Backup', lang: 'en-GB', localService: false }
  ];
  api.callPlayers(['雅雯', '承昀'], 'court1');
  await wait(500);
  assert('chinese names use zh-TW voice and final court instruction', context.__spokenUtterances.map((u) => u.lang).join(',') === 'zh-TW,zh-TW,zh-TW' && context.__spokenUtterances[2].text === '請到1號場');
  assert('chinese names prefer exact local zh-TW voice', context.__spokenUtterances.every((u) => u.voiceName === 'Taiwan Local'));

  context.__spokenUtterances = [];
  api.callPlayers(['Kevin', 'Amy'], 'court2');
  await wait(500);
  assert('english names use en-US voice and final instruction uses zh-TW', context.__spokenUtterances.map((u) => u.lang).join(',') === 'en-US,en-US,zh-TW' && context.__spokenUtterances[2].text === '請到2號場');
  assert('english names prefer exact local en-US voice', context.__spokenUtterances[0].voiceName === 'US Local' && context.__spokenUtterances[1].voiceName === 'US Local');

  context.__spokenUtterances = [];
  api.callPlayers(['雅雯', 'Kevin', '承昀', 'Amy'], 'court3');
  await wait(800);
  assert('mixed call switches zh en zh en then final zh', context.__spokenUtterances.map((u) => u.lang).join(',') === 'zh-TW,en-US,zh-TW,en-US,zh-TW');
  assert('mixed Chinese English name prioritizes Chinese', api.detectNameLanguage('Amy王') === 'zh-TW');

  context.__voices = [];
  context.__spokenUtterances = [];
  api.callPlayers(['Kevin'], 'court1');
  await wait(400);
  assert('empty voices fallback does not crash and still speaks', context.__spokenUtterances.length === 2 && context.__spokenUtterances[0].lang === 'en-US' && context.__spokenUtterances[1].lang === 'zh-TW' && !context.__spokenUtterances[0].voiceName);

  context.__voices = [
    { name: 'Taiwan Local', lang: 'zh-TW', localService: true },
    { name: 'US Local', lang: 'en-US', localService: true }
  ];
  context.__spokenUtterances = [];
  api.callPlayers(['雅雯', 'Kevin'], 'court2');
  await wait(500);
  context.__spokenUtterances = [];
  api.repeatLastCall();
  await wait(500);
  assert('repeat last call uses bilingual sequence', context.__spokenUtterances.map((u) => u.lang).join(',') === 'zh-TW,en-US,zh-TW' && context.__spokenUtterances[2].text === '請到2號場');

  installFakeAudio(context);
  context.__spokenUtterances = [];
  context.__playedAudio = [];
  context.__audioCreated = [];
  context.__audioOk = { 'blob:test': true };

  api.setState(baseState([], { courtLabels: { court1: '1', court2: '2', court3: '3' } }));
  api.setAutoCallModeForTest('off');
  context.__audioCreated = [];
  context.document.getElementById('court1LabelInput').value = '1';
  context.document.getElementById('court2LabelInput').value = '2';
  context.document.getElementById('court3LabelInput').value = '3';
  await api.saveCourtLabels();
  assert('court label save with auto-call off does not Edge check', context.__audioCreated.length === 0 && !/Edge 音源檢查中/.test(context.document.getElementById('edgeReadyStatus').textContent));

  api.setAutoCallModeForTest('browser');
  context.__audioCreated = [];
  await api.saveCourtLabels();
  assert('court label save with browser voice does not Edge check', context.__audioCreated.length === 0 && api.getState().settings.autoCallMode === 'browser' && !/Edge 音源檢查中/.test(context.document.getElementById('edgeReadyStatus').textContent));

  api.setAutoCallModeForTest('edge');
  context.__audioCreated = [];
  await seedLocalVoices(api, api.requiredLocalVoiceAssets([], true, false));
  await api.saveCourtLabels();
  assert('court label save with Edge mode rechecks local audio', api.getState().settings.autoCallMode === 'edge' && /本機場地音源 Ready/.test(context.document.getElementById('edgeReadyStatus').textContent));

  api.setState(baseState([
    player('court-player', '柯', 'court1', 1),
    player('rest-player', 'Chris', 'rest', null)
  ]));
  await seedLocalVoices(api, api.requiredLocalVoiceAssetsForToday());
  const onCourtEdge = await api.enableAutoCallWithEdgeCheck();
  assert('on-court players can enable Edge from complete active roster', onCourtEdge.ok && api.getState().settings.autoCallMode === 'edge' && api.getState().players.some((p) => p.zone === 'court1'));

  const resetForEdge = api.resetToday();
  api.tap('modalOkBtn');
  await resetForEdge;
  assert('reset today returns everyone to rest before Edge check', api.getState().players.every((p) => p.zone === 'rest' && p.slot === null));

  api.setState(baseState([
    player('rest-a', ' 柯 ', 'rest', null),
    player('rest-b', 'Chris', 'rest', null),
    player('rest-c', '柯', 'rest', null)
  ]));
  assert('active roster names trim and dedupe for Edge check', api.restPlayerNamesForEdgeCheck().join('|') === '柯|Chris');
  await seedLocalVoices(api, api.requiredLocalVoiceAssetsForToday());

  const checkingEdge = api.enableAutoCallWithEdgeCheck();
  const autoCallBody = context.document.getElementById('autoCallBody');
  const edgeStatus = context.document.getElementById('edgeReadyStatus');
  assert('Edge checking state keeps status visible before preload completes', autoCallBody.classList.contains('mode-checking') && !autoCallBody.classList.contains('mode-off') && /Edge 音源檢查中/.test(edgeStatus.textContent));
  assert('Edge checking disables mode selectors', context.document.getElementById('edgeCallBtn').disabled && context.document.getElementById('autoCallOffBtn').disabled && context.document.getElementById('browserCallBtn').disabled);
  await checkingEdge;

  const readyEdge = await api.enableAutoCallWithEdgeCheck();
  assert('all required local MP3 assets enable Edge ready', readyEdge.ok && readyEdge.ready === 6 && readyEdge.total === 6 && api.getState().settings.autoCallEnabled === true && /本機音源 Ready/.test(context.document.getElementById('edgeReadyStatus').textContent));

  api.setState(baseState([player('rename-edge', '柯', 'court1', 1)]));
  await seedLocalVoices(api, api.requiredLocalVoiceAssetsForToday());
  await api.enableAutoCallWithEdgeCheck();
  const renameSlot = new FakeElement('div');
  renameSlot.classList.add('slot');
  renameSlot.setAttribute('data-zone', 'court1');
  renameSlot.setAttribute('data-slot', '1');
  const renameChip = new FakeElement('div');
  renameChip.classList.add('player-chip');
  renameChip.setAttribute('data-player-id', 'rename-edge');
  renameChip.parentNode = renameSlot;
  await api.handleBoardInteraction(eventFor(renameChip));
  context.document.getElementById('renamePlayerInput').value = '新缺檔';
  api.renameSelected();
  await wait(80);
  const renamedEdgePlayer = api.getState().players.find((p) => p.id === 'rename-edge');
  assert('Edge rename missing MP3 keeps player position and Edge missing mode', renamedEdgePlayer.name === '新缺檔' && renamedEdgePlayer.zone === 'court1' && renamedEdgePlayer.slot === 1 && api.getState().settings.autoCallMode === 'edge' && /Edge 缺少/.test(context.document.getElementById('edgeReadyStatus').textContent));

  api.setState(baseState([
    player('rest-a', '柯', 'rest', null),
    player('rest-b', 'Missing Voice', 'rest', null)
  ]));
  await seedLocalVoices(api, api.requiredLocalVoiceAssets(['柯'], true, true));
  const missingEdge = await api.enableAutoCallWithEdgeCheck();
  assert('missing active-roster MP3 keeps Edge mode with count summary', !missingEdge.ok && missingEdge.missing.join('|') === 'Missing Voice' && api.getState().settings.autoCallMode === 'edge' && api.getState().settings.autoCallEnabled === true && /Edge 缺少 1 個本機音源/.test(missingEdge.message) && !/Missing Voice/.test(missingEdge.message));
  await api.refreshLocalVoiceStatus();
  assert('generate missing button remains accessible outside collapsed details', context.document.getElementById('generateMissingVoicesBtn').style.display !== 'none' && context.document.getElementById('localVoiceList').style.display === 'none');
  api.tap('toggleLocalVoiceDetailsBtn');
  await api.refreshLocalVoiceStatus();
  assert('expanded local voice details show full missing names', context.document.getElementById('localVoiceList').style.display !== 'none' && /Missing Voice/.test(context.document.getElementById('localVoiceList').innerHTML));
  api.tap('toggleLocalVoiceDetailsBtn');

  context.__spokenUtterances = [];
  api.callPlayers(['Missing Voice'], 'court1');
  await wait(500);
  assert('Edge missing call does not fall back to browser', context.__spokenUtterances.length === 0 && /Edge 缺少/.test(context.document.getElementById('edgeReadyStatus').textContent));
  api.setAutoCallModeForTest('browser');
  context.__spokenUtterances = [];
  api.callPlayers(['Missing Voice'], 'court1');
  await wait(500);
  assert('browser speech fallback still works when browser mode selected', context.__spokenUtterances.some((u) => u.text === 'Missing Voice'));

  api.setAutoCallModeForTest('edge');
  context.__spokenUtterances = [];
  context.__playedAudio = [];
  await seedLocalVoices(api, api.requiredLocalVoiceAssets(['柯'], true, false));
  api.callPlayers(['柯'], 'court1');
  await wait(700);
  assert('complete local mp3 call uses IndexedDB audio only', context.__playedAudio.length === 2 && context.__playedAudio.every((src) => src === 'blob:test') && context.__spokenUtterances.length === 0);

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  await seedLocalVoices(api, api.requiredLocalVoiceAssets(['Chris 哥'], true, false));
  api.callPlayers(['Chris 哥'], 'court2');
  await wait(900);
  assert('english name plus ge uses base English local mp3 before court', context.__playedAudio.length === 2 && context.__playedAudio.every((src) => src === 'blob:test') && context.__spokenUtterances.length === 0 && api.edgeSpokenName('Chris 哥') === 'Chris');

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  api.callPlayers(['Chris 姊'], 'court2');
  await wait(900);
  assert('english name plus jie shares base English local mp3 before court', context.__playedAudio.length === 2 && context.__playedAudio.every((src) => src === 'blob:test') && context.__spokenUtterances.length === 0 && api.edgeSpokenName('Chris 姊') === 'Chris');
  context.__playedAudio = [];
  context.__spokenUtterances = [];
  api.repeatLastCall();
  await wait(900);
  assert('repeat last call follows Edge local audio path', context.__playedAudio.length === 2 && context.__playedAudio.every((src) => src === 'blob:test') && context.__spokenUtterances.length === 0);

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  api.callPlayers(['柯'], 'court3');
  await wait(900);
  assert('mp3 court 3 uses local audio without speech', context.__playedAudio.length === 2 && context.__playedAudio.every((src) => src === 'blob:test') && context.__spokenUtterances.length === 0);

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  api.setState(baseState([
    player('next-a', '柯', 'next1', 1),
    player('next-b', 'Chris', 'next1', 2),
    player('next-c', 'Bobo', 'next2', 1)
  ]));
  api.setAutoCallModeForTest('edge');
  await seedLocalVoices(api, api.requiredLocalVoiceAssets(['柯', 'Chris'], false, true));
  await api.prepareFirstNextGroupCall();
  await wait(900);
  assert('prepare button calls only first Next group with local prepare audio', context.__playedAudio.length === 3 && context.__playedAudio.every((src) => src === 'blob:test') && context.__spokenUtterances.length === 0);

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  context.__audioOk = { 'blob:test': true };
  api.callPlayers(['Chris 哥'], 'court2');
  await wait(900);
  assert('english suffix Edge no longer requires ge mp3', context.__playedAudio.length === 2 && context.__spokenUtterances.length === 0);

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  await api.localVoiceClear('player');
  await seedLocalVoices(api, api.requiredLocalVoiceAssets(['柯'], true, true));
  api.callPlayers(['Bobo 哥'], 'court1');
  await wait(500);
  assert('Edge missing english mp3 does not fall back to browser', context.__playedAudio.length === 0 && context.__spokenUtterances.length === 0 && /Edge 缺少 1 個本機音源/.test(context.document.getElementById('edgeReadyStatus').textContent));

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  api.setState(baseState([], { courtLabels: { court1: 'A', court2: '2', court3: '3' } }));
  api.setAutoCallModeForTest('edge');
  await seedLocalVoices(api, api.requiredLocalVoiceAssets(['柯'], false, false));
  api.callPlayers(['柯'], 'court1');
  await wait(900);
  assert('Edge missing court phrase does not partially play or fall back to browser', context.__playedAudio.length === 0 && context.__spokenUtterances.length === 0 && /場地 1/.test(context.document.getElementById('edgeReadyStatus').textContent));

  api.setState(baseState([player('gen1', 'Bobo 哥', 'rest', null)], { courtLabels: { court1: '1', court2: '2', court3: '3' } }));
  await api.localVoiceClear();
  context.__fetchContentType = 'audio/mpeg';
  context.navigator.onLine = false;
  const offlineGenerate = await api.generateMissingVoiceAssets();
  assert('offline missing voice generation is blocked', offlineGenerate.reason === 'offline' && /沒有網路/.test(context.document.getElementById('voiceGenerateStatus').textContent));
  context.navigator.onLine = true;
  const generated = await api.generateMissingVoiceAssets();
  assert('missing voices generate through production worker and store locally', generated.ok && generated.generated === 5 && /api\/voice\/generate/.test(context.__lastFetchUrl));
  const afterGenerate = await api.localVoiceCheck(api.requiredLocalVoiceAssetsForToday());
  assert('generated voices satisfy current Ana HsiaoChen spec', afterGenerate.missing.length === 0);
  const ariaDesc = api.voiceAssetDescriptor('player', 'Old Aria', 'en-US');
  await api.localVoicePut(Object.assign({}, ariaDesc, { voice: 'en-US-AriaNeural', rate: '-20%', blob: new Blob(['old'], { type: 'audio/mpeg' }), createdAt: '2026-07-12T00:00:00.000Z' }));
  const ariaCheck = await api.localVoiceCheck([ariaDesc]);
  assert('old Aria local asset does not satisfy current spec', ariaCheck.missing.length === 1);
  await api.localVoiceClear('player');
  const clearPlayerCheck = await api.localVoiceCheck(api.requiredLocalVoiceAssetsForToday());
  assert('clear player voice assets only removes player type', clearPlayerCheck.missing.some((desc) => desc.type === 'player') && clearPlayerCheck.ready.every((desc) => desc.type !== 'player'));

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  api.setState(baseState([], { courtLabels: { court1: '5', court2: '2', court3: '3' } }));
  api.setAutoCallModeForTest('browser');
  api.callPlayers(['柯'], 'court1');
  await wait(900);
  assert('Browser court 5 uses browser speech once and no mp3', context.__spokenUtterances.filter((u) => u.text === '請到5號場').length === 1 && context.__playedAudio.length === 0);

  context.__spokenUtterances = [];
  context.__playedAudio = [];
  context.__audioOk = {};
  api.setState(baseState([]));
  api.callPlayers(['柯'], 'court1');
  await wait(900);
  assert('audio failure falls back and does not block call', context.__spokenUtterances.some((u) => u.text === '柯') && context.__spokenUtterances.some((u) => u.text === '請到1號場'));

  context.__spokenUtterances = [];
  api.callPlayers(['雅雯'], 'court1');
  api.callPlayers(['Kevin'], 'court2');
  await wait(700);
  assert('rapid calls cancel previous speech queue', context.__speechCancelCount >= 2 && context.__spokenUtterances.some((u) => u.text === 'Kevin'));
  delete context.Audio;

  context.__voices = [
    { name: 'Taiwan Auto', lang: 'zh-TW', localService: true, voiceURI: 'zh-auto' },
    { name: 'Chinese Selected', lang: 'zh-TW', localService: false, voiceURI: 'zh-selected' },
    { name: 'US Auto', lang: 'en-US', localService: true, voiceURI: 'en-auto' },
    { name: 'English Selected', lang: 'en-GB', localService: false, voiceURI: 'en-selected' }
  ];
  api.setState(baseState([], { zhVoiceId: 'zh-selected', enVoiceId: 'en-selected', voiceRate: 'fast', voicePitch: 'high' }));
  context.__spokenUtterances = [];
  api.callPlayers(['雅雯', 'Kevin'], 'court1');
  await wait(500);
  assert('selected Chinese and English voices are used', context.__spokenUtterances[0].voiceName === 'Chinese Selected' && context.__spokenUtterances[1].voiceName === 'English Selected' && context.__spokenUtterances[2].voiceName === 'Chinese Selected');
  assert('rate and pitch apply to both selected voices', context.__spokenUtterances.every((u) => u.rate === 1.18 && u.pitch === 1.18));

  api.setState(baseState([], { zhVoiceId: 'missing-zh', enVoiceId: 'missing-en' }));
  context.__spokenUtterances = [];
  api.callPlayers(['雅雯', 'Kevin'], 'court1');
  await wait(500);
  assert('missing saved voices fall back automatically', context.__spokenUtterances[0].voiceName === 'Taiwan Auto' && context.__spokenUtterances[1].voiceName === 'US Auto');

  const emptyVoiceContext = createContext();
  vm.createContext(emptyVoiceContext);
  vm.runInContext(mainScript, emptyVoiceContext);
  const emptyVoiceApi = emptyVoiceContext.window.__badmintonIpadV1;
  assert('initial empty voice selectors do not crash', !!emptyVoiceApi && emptyVoiceContext.document.getElementById('zhVoiceSelect').innerHTML.indexOf('自動推薦') >= 0);
  emptyVoiceContext.__voices = [
    { name: 'Taiwan Reloaded', lang: 'zh-TW', localService: true, voiceURI: 'zh-reloaded' },
    { name: 'Taiwan Reloaded Copy', lang: 'zh-TW', localService: true, voiceURI: 'zh-reloaded' },
    { name: 'English Reloaded', lang: 'en-US', localService: true, voiceURI: 'en-reloaded' }
  ];
  emptyVoiceContext.document.getElementById('zhVoiceSelect').value = 'zh-reloaded';
  emptyVoiceContext.speechSynthesis.onvoiceschanged();
  assert('voiceschanged populates Chinese and English selectors', emptyVoiceContext.document.getElementById('zhVoiceSelect').innerHTML.indexOf('Taiwan Reloaded | zh-TW') >= 0 && emptyVoiceContext.document.getElementById('enVoiceSelect').innerHTML.indexOf('English Reloaded | en-US') >= 0);
  assert('voiceschanged preserves current available selection', emptyVoiceContext.document.getElementById('zhVoiceSelect').value === 'zh-reloaded');
  assert('voice selector avoids duplicate option values', emptyVoiceContext.document.getElementById('zhVoiceSelect').innerHTML.indexOf('zh-reloaded') === emptyVoiceContext.document.getElementById('zhVoiceSelect').innerHTML.lastIndexOf('zh-reloaded'));

  const floatBtn = context.document.getElementById('floatButton');
  floatBtn.dispatchEvent({ type: 'touchstart', target: floatBtn, touches: [{ clientX: 20, clientY: 120 }], cancelable: true, preventDefault() {}, stopPropagation() {} });
  floatBtn.dispatchEvent({ type: 'touchmove', target: floatBtn, touches: [{ clientX: 22, clientY: 123 }], cancelable: true, preventDefault() {}, stopPropagation() {} });
  floatBtn.dispatchEvent({ type: 'touchend', target: floatBtn, changedTouches: [{ clientX: 22, clientY: 123 }], cancelable: true, preventDefault() {}, stopPropagation() {} });
  assert('floating button small touch move still opens panel', context.document.getElementById('floatPanel').classList.contains('open'));
  context.document.getElementById('closePanelBtn').dispatchEvent({ type: 'touchend', target: context.document.getElementById('closePanelBtn'), cancelable: true, preventDefault() {}, stopPropagation() {} });

  const mediumContext = createContext();
  vm.createContext(mediumContext);
  vm.runInContext(mainScript, mediumContext);
  mediumContext.document.documentElement.classList.add('legacyIpad');
  const mediumFloatBtn = mediumContext.document.getElementById('floatButton');
  mediumFloatBtn.dispatchEvent({ type: 'touchstart', target: mediumFloatBtn, touches: [{ clientX: 20, clientY: 120 }], cancelable: true, preventDefault() {}, stopPropagation() {} });
  mediumFloatBtn.dispatchEvent({ type: 'touchmove', target: mediumFloatBtn, touches: [{ clientX: 34, clientY: 132 }], cancelable: true, preventDefault() {}, stopPropagation() {} });
  mediumFloatBtn.dispatchEvent({ type: 'touchend', target: mediumFloatBtn, changedTouches: [{ clientX: 34, clientY: 132 }], cancelable: true, preventDefault() {}, stopPropagation() {} });
  assert('legacy floating medium touch move still opens panel', mediumContext.document.getElementById('floatPanel').classList.contains('open'));

  const restoredContext = createContext();
  restoredContext.localStorage.setItem('badminton3x3.ipad.v1.state', JSON.stringify(baseState([player('p1', 'A', 'court1', 1)])));
  restoredContext.localStorage.setItem('badminton3x3.ipad.v1.state.selectedPlayer', JSON.stringify({ playerId: 'p1', name: 'A', fromZone: 'court1', fromSlot: 1 }));
  vm.createContext(restoredContext);
  vm.runInContext(mainScript, restoredContext);
  const restoredApi = restoredContext.window.__badmintonIpadV1;
  const restoredTargetSlot = new FakeElement('div');
  restoredTargetSlot.classList.add('slot');
  restoredTargetSlot.setAttribute('data-zone', 'court2');
  restoredTargetSlot.setAttribute('data-slot', '1');
  await restoredApi.handleBoardInteraction(eventFor(restoredTargetSlot));
  assert('selected player restores from local storage after reload', restoredApi.getState().players[0].zone === 'court2');

  api.setState(baseState([
    player('p1', 'A', 'next1', 1),
    player('p2', 'B', 'next1', 2),
    player('p3', 'C', 'next1', 3)
  ]));
  const incompleteCancel = api.nextUp('next1');
  api.tap('modalCancelBtn');
  await incompleteCancel;
  assert('next with 3 players cancel does not move', api.getState().players.every((p) => p.zone === 'next1'));

  const incompleteConfirm = api.nextUp('next1');
  api.tap('modalOkBtn');
  await incompleteConfirm;
  assert('next with 3 players confirm moves to court1', api.getState().players.every((p) => p.zone === 'court1'));

  api.setState(baseState([
    player('p1', 'A', 'next1', 1),
    player('p2', 'B', 'next1', 2),
    player('p3', 'C', 'next1', 3),
    player('p4', 'D', 'next1', 4)
  ]));
  await api.nextUp('next1');
  assert('next with 4 players moves to court1', api.getState().players.every((p) => p.zone === 'court1'));

  api.setState(baseState([
    player('p1', 'A', 'next1', 1),
    player('p2', 'B', 'next1', 2),
    player('p3', 'C', 'next1', 3)
  ], { freePlayMode: false, autoArrangeMode: true }));
  const autoPartial = api.nextUp('next1');
  api.tap('modalOkBtn');
  await autoPartial;
  assert('auto arrange next with 3 players confirm moves', api.getState().players.every((p) => p.zone === 'court1'));

  api.setState(baseState([
    player('n1', 'A', 'next1', 1),
    player('n2', 'B', 'next1', 2),
    player('n3', 'C', 'next1', 3),
    player('n4', 'D', 'next1', 4),
    player('n5', 'E', 'next2', 1)
  ]));
  const next1Head = new FakeElement('button');
  next1Head.classList.add('zone-head');
  next1Head.setAttribute('data-next', 'next1');
  await api.handleBoardInteraction(eventFor(next1Head));
  assert('Next1 header tap still runs nextUp', api.getState().players.filter((p) => p.zone === 'court1').length === 4 && api.getState().players.some((p) => p.id === 'n5' && p.zone === 'next2'));
  api.setState(baseState([
    player('n1', 'A', 'next1', 1),
    player('n5', 'E', 'next2', 1)
  ]));
  const next2Head = new FakeElement('button');
  next2Head.classList.add('zone-head');
  next2Head.setAttribute('data-display-zone', 'next2');
  await api.handleBoardInteraction(eventFor(next2Head));
  assert('Next2 header tap is display-only', api.getState().players.some((p) => p.id === 'n5' && p.zone === 'next2'));
  const restHead = new FakeElement('button');
  restHead.classList.add('zone-head');
  restHead.setAttribute('data-rest-display', 'rest');
  await api.handleBoardInteraction(eventFor(restHead));
  assert('Rest header tap is inert and does not move selected player', api.getState().players.some((p) => p.id === 'n1' && p.zone === 'next1') && api.getState().players.some((p) => p.id === 'n5' && p.zone === 'next2'));

  api.setState(baseState([
    player('p1', 'A', 'court1', 1),
    player('p2', 'B', 'court1', 2),
    player('p3', 'C', 'court1', 3),
    player('p4', 'D', 'court1', 4)
  ]));
  const head = new FakeElement('button');
  head.classList.add('zone-head');
  head.setAttribute('data-court', 'court1');
  const down = api.handleBoardInteraction(eventFor(head));
  assert('court down dialog title names court', context.document.getElementById('modalTitle').textContent === '場地 1 下場');
  assert('court down dialog message is empty', context.document.getElementById('modalMessage').textContent === '');
  assert('court down dialog shows player cards', (context.document.getElementById('modalExtra').innerHTML.match(/court-down-confirm-card/g) || []).length === 4);
  assert('court down dialog removes game-count text', !/場次 \+1/.test(context.document.getElementById('modalExtra').innerHTML || ''));
  assert('court down dialog ok button is down', context.document.getElementById('modalOkBtn').textContent === '下場');
  api.tap('modalOkBtn');
  await down;
  assert('court head touch moves players to rest', api.getState().players.every((p) => p.zone === 'rest'));
  assert('court down adds one game', api.getState().players.every((p) => p.games === 1));

  api.setState(baseState([player('p1', 'A', 'court1', 1)]));
  const sourceSlot = new FakeElement('div');
  sourceSlot.classList.add('slot');
  sourceSlot.setAttribute('data-zone', 'court1');
  sourceSlot.setAttribute('data-slot', '1');
  const sourceChip = new FakeElement('div');
  sourceChip.classList.add('player-chip');
  sourceChip.setAttribute('data-player-id', 'p1');
  sourceChip.parentNode = sourceSlot;
  await api.handleBoardInteraction(eventFor(sourceChip));
  assert('selected player saved to session storage', /"playerId":"p1"/.test(context.sessionStorage.getItem('badminton3x3.ipad.v1.state.selectedPlayer') || ''));
  assert('selected banner highlights player name', /class="selected-name">A<\/span>/.test(context.document.getElementById('selectedText').innerHTML || ''));
  assert('selected admin bar shows read-only count name and cancel columns', context.document.getElementById('selectedAdminCount').textContent === '0' && context.document.getElementById('selectedAdminCount').classList.contains('show') && context.document.getElementById('selectedAdminName').textContent === 'A' && context.document.getElementById('selectedAdminCancelBtn').classList.contains('show'));
  assert('selected admin bar does not add game edit controls', !context.document.getElementById('selectedAdminBar').innerHTML.includes('+1') && !context.document.getElementById('selectedAdminBar').innerHTML.includes('-1'));
  api.tap('selectedAdminCancelBtn');
  assert('selected admin cancel uses existing clear selection action', !context.sessionStorage.getItem('badminton3x3.ipad.v1.state.selectedPlayer') && !context.document.getElementById('selectedAdminCount').classList.contains('show'));
  await api.handleBoardInteraction(eventFor(sourceChip));
  api.setSelectedPlayerColor('#fecaca');
  assert('selected player color can be changed', api.getState().players[0].color === '#fecaca');
  const targetSlot = new FakeElement('div');
  targetSlot.classList.add('slot');
  targetSlot.setAttribute('data-zone', 'court2');
  targetSlot.setAttribute('data-slot', '1');
  await api.handleBoardInteraction(eventFor(targetSlot));
  assert('selected board player moves to tapped empty slot', api.getState().players[0].zone === 'court2' && api.getState().players[0].slot === 1);
  assert('selected player cleared from session storage after move', !context.sessionStorage.getItem('badminton3x3.ipad.v1.state.selectedPlayer'));
  await api.handleBoardInteraction(eventFor(sourceChip));
  const restDrop = new FakeElement('div');
  restDrop.classList.add('rest-board-drop');
  await api.handleBoardInteraction(eventFor(restDrop));
  assert('selected board player moves to board rest area', api.getState().players[0].zone === 'rest' && api.getState().players[0].slot === null);

  api.setState(baseState([
    player('p1', 'A', 'court1', 1, 5),
    player('p2', 'B', 'next1', 1, 3)
  ]));
  const reset = api.resetToday();
  api.tap('modalOkBtn');
  await reset;
  assert('reset today clears locations and games', api.getState().players.every((p) => p.zone === 'rest' && p.slot === null && p.games === 0));
  assert('reset today runs final board name fit after structural render', context.document.getElementById('courtRow').innerHTML.indexOf('data-player-id') < 0 && context.document.getElementById('nextRow').innerHTML.indexOf('data-zone-card="rest"') >= 0);

  api.setState(baseState([
    player('p1', 'CourtA', 'court1', 1, 5),
    player('p2', 'NextB', 'next1', 2, 3),
    player('p3', 'RestC', 'rest', null, 1)
  ]));
  context.__lastFetchUrl = '';
  api.showTodayRosterEditor();
  assert('today roster editor opens with current active roster', /CourtA/.test(context.document.getElementById('todayRosterTextArea').value) && /NextB/.test(context.document.getElementById('todayRosterTextArea').value) && /RestC/.test(context.document.getElementById('todayRosterTextArea').value));
  assert('today roster editor does not call remote api', !context.__lastFetchUrl);
  api.tap('modalCancelBtn');

  api.setState(baseState([
    player('p1', 'CourtA', 'court1', 1, 5),
    player('p2', 'NextB', 'next1', 2, 3),
    player('p3', 'RestC', 'rest', null, 1)
  ]));
  await api.saveTodayRosterFromText('CourtA\nNextB\nRestC\nNewD');
  let rosterState = api.getState();
  const retainedCourt = rosterState.players.find((p) => p.id === 'p1');
  const retainedNext = rosterState.players.find((p) => p.id === 'p2');
  const newPlayer = rosterState.players.find((p) => p.name === 'NewD');
  assert('today roster retained players preserve identity color games and location', retainedCourt && retainedCourt.name === 'CourtA' && retainedCourt.games === 5 && retainedCourt.zone === 'court1' && retainedCourt.slot === 1 && retainedNext && retainedNext.games === 3 && retainedNext.zone === 'next1' && retainedNext.slot === 2);
  assert('today roster added player enters rest', newPlayer && newPlayer.zone === 'rest' && newPlayer.slot === null && newPlayer.games === 0);
  assert('today roster save returns to measurable board before final name fit', context.document.getElementById('courtRow').innerHTML.indexOf('CourtA') >= 0 && context.document.getElementById('nextRow').innerHTML.indexOf('NewD') >= 0);

  api.setState(baseState([
    player('p1', 'OldA', 'court1', 1, 5),
    player('p2', 'OldB', 'next1', 2, 3)
  ]));
  await api.saveTodayRosterFromText('NewA\nOldB');
  rosterState = api.getState();
  const renamed = rosterState.players.find((p) => p.id === 'p1');
  assert('today roster unambiguous rename preserves identity and location', renamed && renamed.name === 'NewA' && renamed.games === 5 && renamed.zone === 'court1' && renamed.slot === 1);

  api.setState(baseState([
    player('p1', 'KeepA', 'court1', 1, 5),
    player('p2', 'RemoveB', 'next1', 2, 3)
  ]));
  const cancelRemoval = api.saveTodayRosterFromText('KeepA');
  api.tap('modalCancelBtn');
  await cancelRemoval;
  rosterState = api.getState();
  assert('today roster on-board removal cancel keeps roster unchanged', rosterState.players.find((p) => p.id === 'p2').isActive !== false && rosterState.players.find((p) => p.id === 'p2').zone === 'next1');
  const confirmRemoval = api.saveTodayRosterFromText('KeepA');
  api.tap('modalOkBtn');
  await confirmRemoval;
  rosterState = api.getState();
  assert('today roster confirmed removal deactivates without clearing retained court', rosterState.players.find((p) => p.id === 'p1').zone === 'court1' && rosterState.players.find((p) => p.id === 'p2').isActive === false);

  api.setState(baseState([player('p1', 'A', 'court1', 1, 2)]));
  await api.saveTodayRosterFromText('A\nA');
  assert('today roster duplicate names are blocked', api.getState().players.length === 1 && api.getState().players[0].zone === 'court1' && api.getState().players[0].games === 2);

  api.importPlayersFromText(JSON.stringify({ players: [{ name: '匯入A', color: '#fecaca' }, { name: '匯入B', games: 9 }] }));
  assert('paste import replaces list', api.getState().players.length === 2 && api.getState().players[0].name === '匯入A');
  assert('paste import resets games', api.getState().players.every((p) => p.games === 0 && p.zone === 'rest'));
  api.importPlayersFromText('[A]\n[B]\nC');
  assert('plain pasted names import', api.getState().players.length === 3 && api.getState().players[0].name === 'A' && api.getState().players[1].name === 'B' && api.getState().players[2].name === 'C');
  assert('plain pasted names default to blue', api.getState().players.every((p) => p.color === '#bfdbfe'));

  api.setState(baseState([
    player('old1', '舊A', 'court1', 1, 7),
    player('old2', '舊B', 'next1', 1, 2)
  ]));
  context.__fetchData = {
    ok: true,
    data: [
      {
        id: 'rian__EVT_TEST_001',
        eventDate: '2026-08-24',
        name: '日安',
        status: 'open',
        confirmedCount: 3,
        waitingCount: 1,
        maxPeople: 14
      }
    ]
  };
  const eventList = await api.requestRosterApi('listEvents', {});
  assert('roster api lists shuttle rian open events', /\/sites\/rian\/events/.test(context.__lastFetchUrl) && /status=open/.test(context.__lastFetchUrl) && eventList.events.length === 1);
  context.__fetchData = {
    ok: true,
    data: {
      event: { id: 'rian__EVT_TEST_001', name: '日安', eventDate: '2026-08-24' },
      fixedConfirmed: [
        { id: 'F2', name: '新B', orderNo: 2, signupType: 'fixed' },
        { id: 'F1', name: '新A', orderNo: 1, signupType: 'fixed' }
      ],
      tempConfirmed: [
        { id: 'T3', name: '新C', orderNo: 3, signupType: 'temp' }
      ],
      fixedWaiting: [
        { id: 'W1', name: '等待A', orderNo: 4, signupType: 'fixed' }
      ],
      fixedLeave: [
        { id: 'L1', name: '請假A', orderNo: 5, signupType: 'fixed' }
      ],
      summary: { confirmedCount: 3, waitingCount: 1, leaveCount: 1 }
    }
  };
  const rosterData = await api.requestRosterApi('previewRoster', { eventId: 'rian__EVT_TEST_001' });
  api.importRosterPlayers(rosterData.players, rosterData.event);
  assert('roster api reads selected shuttle roster', /\/events\/rian__EVT_TEST_001\/roster/.test(context.__lastFetchUrl));
  assert('roster api import clears old list', api.getState().players.length === 3 && api.getState().players[0].name === '新A');
  assert('roster api import excludes waiting and leave players', !api.getState().players.some((p) => /等待|請假/.test(p.name)));
  assert('roster api import puts all players in rest', api.getState().players.every((p) => p.zone === 'rest' && p.slot === null));
  assert('roster api import resets games', api.getState().players.every((p) => p.games === 0));
  assert('roster api import defaults all players to blue', api.getState().players.every((p) => p.color === '#bfdbfe'));

  api.setState(baseState([player('old1', '保留A', 'court1', 1, 4)]));
  context.__fetchData = { ok: false, error: { message: 'API failed' } };
  let failed = false;
  try {
    await api.requestRosterApi('previewRoster', { eventId: 'rian__EVT_TEST_002' });
  } catch (err) {
    failed = true;
  }
  assert('roster api failure rejects', failed);
  assert('roster api failure does not overwrite existing players', api.getState().players.length === 1 && api.getState().players[0].name === '保留A' && api.getState().players[0].zone === 'court1');

  api.setState(baseState([player('p1', 'A', 'next1', 1)]));
  assert('court entry animation defaults off', api.getState().settings.courtEntryAnimationEnabled === false && api.getState().settings.courtEntryAnimationModule === 'fly-guide-v1');
  api.tap('courtEntryAnimationOnBtn');
  assert('court entry animation setting persists on', api.getState().settings.courtEntryAnimationEnabled === true);
  context.document.documentElement.classList.add('legacyIpad');
  assert('legacy iPad never runs court entry fly animation', api.courtEntryAnimationShouldRun() === false);
  context.document.documentElement.classList.remove('legacyIpad');
  api.tap('courtEntryAnimationOffBtn');
  assert('court entry animation setting persists off', api.getState().settings.courtEntryAnimationEnabled === false);

  api.exportJson();
  assert('copy list export opens plain names textarea', context.document.getElementById('exportTextArea').value.split('\n').length === api.getState().players.length && !/badminton-player-list-v1/.test(context.document.getElementById('exportTextArea').value));
  api.tap('modalOkBtn');

  api.exportLogCsv();
  assert('today log export opens textarea', /logId/.test(context.document.getElementById('exportTextArea').value) && /players/.test(context.document.getElementById('exportTextArea').value));
  api.tap('modalOkBtn');

  api.setState(baseState([player('p1', 'A', 'rest', null)]));
  const clear = api.clearAll();
  api.tap('modalOkBtn');
  await wait(0);
  api.tap('modalOkBtn');
  await withTimeout(clear, 'clear all double confirm');
  assert('clear all removes players', api.getState().players.length === 0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});

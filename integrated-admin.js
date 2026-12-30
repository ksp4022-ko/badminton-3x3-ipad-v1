(function(){
 'use strict';
 var tools=document.getElementById('adminTools');
 if(!tools||!window.BoardPreview)return;
 function element(tag,cls,text){var node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;}
 function card(bodyId){var node=document.getElementById(bodyId).parentNode;node.classList.add('preview-managed-card');return node;}
 function heading(node,title,hidden){var h=node.querySelector('h3');h.innerHTML='';h.appendChild(element('span','',title));h.hidden=!!hidden;}
 var home=element('div','preview-admin-home');home.id='previewAdminHome';
 var top=element('div','preview-top-grid'),session=element('section','preview-session'),quick=element('section','preview-quick');
 session.setAttribute('aria-label','聚會與名單');quick.setAttribute('aria-label','排場操作');
 var sessionHead=element('div','preview-session-head'),start=document.getElementById('previewGatheringBtn');
 start.textContent='';start.setAttribute('aria-label','快速開場');var startIcon=element('span','status-start-icon','▶');startIcon.setAttribute('aria-hidden','true');start.appendChild(startIcon);start.appendChild(element('span','status-start-text','快速開場'));sessionHead.appendChild(element('h2','','今日聚會'));sessionHead.appendChild(start);session.appendChild(sessionHead);
 var rosterStatus=element('div','preview-roster-status');rosterStatus.id='previewRosterStatus';rosterStatus.setAttribute('aria-live','polite');session.appendChild(rosterStatus);
 session.appendChild(document.getElementById('updateTodayRosterBtn'));
 var today=card('adminTodayBody');quick.appendChild(today);top.appendChild(session);top.appendChild(quick);home.appendChild(top);
 var operationsTitle=element('h2','preview-operations-title','現場操作');quick.insertBefore(operationsTitle,today);
 var actions=element('div','preview-secondary-actions');
 var regroupSplit=element('div','status-regroup-split');['regroupNextBtn','undoRegroupNextBtn'].forEach(function(id){regroupSplit.appendChild(today.querySelector('#'+id));});actions.appendChild(regroupSplit);actions.appendChild(today.querySelector('#randomFillBtn'));
 var undoRegroup=regroupSplit.querySelector('#undoRegroupNextBtn');undoRegroup.textContent='↩️';undoRegroup.setAttribute('aria-label','復原重組');undoRegroup.title='復原重組';
 today.querySelector('.admin-action-grid').appendChild(actions);
 var resetRow=element('div','preview-reset-row');resetRow.appendChild(today.querySelector('#resetTodayBtn'));today.querySelector('.admin-action-grid').appendChild(resetRow);
 function refreshRosterStatus(){
  var players=window.__badmintonIpadV1.getState().players.filter(function(p){return p.isActive!==false;}),court=0,next=0;
  players.forEach(function(p){if(/^court/.test(p.zone))court++;else if(/^next/.test(p.zone))next++;});
  var text=players.length+' 位成員 · '+court+' 位上場 · '+next+' 位預備';if(rosterStatus.textContent!==text)rosterStatus.textContent=text;
 }
 new MutationObserver(refreshRosterStatus).observe(document.getElementById('courtRow'),{childList:true,subtree:true});refreshRosterStatus();
 var voice=element('div','preview-voice-grid');voice.id='previewVoiceGrid';
 var call=card('adminVoiceBody'),assets=card('adminLocalVoiceBody');heading(call,'自動呼叫',false);heading(assets,'本機音源',false);voice.appendChild(call);voice.appendChild(assets);home.appendChild(voice);
 var voicePanels=window.__badmintonIpadV1.getState().settings.previewVoicePanels || {};
 function collapsible(node,bodyId,label,key,buttonId){
  node.classList.add('preview-voice-card');var h=node.querySelector('h3');h.innerHTML='';
  var button=element('button','preview-voice-toggle');button.type='button';button.id=buttonId;button.setAttribute('aria-controls',bodyId);
  var name=element('span','preview-voice-title',label),summary=element('span','preview-voice-summary'),arrow=element('span','preview-voice-arrow','›');arrow.setAttribute('aria-hidden','true');button.appendChild(name);button.appendChild(summary);button.appendChild(arrow);h.appendChild(button);
  function apply(){var closed=voicePanels[key]!==false;node.classList.toggle('preview-voice-collapsed',closed);button.setAttribute('aria-expanded',String(!closed));node.querySelector('#'+bodyId).setAttribute('aria-hidden',String(closed));}
  button.onclick=function(){voicePanels[key]=button.getAttribute('aria-expanded')==='true';window.__badmintonIpadV1.savePreviewSettings({previewVoicePanels:Object.assign({},voicePanels)});apply();};apply();return summary;
 }
 var callSummary=collapsible(call,'adminVoiceBody','自動呼叫','call','previewVoiceToggle');
 var assetSummary=collapsible(assets,'adminLocalVoiceBody','本機音源','assets','previewAssetsToggle');
 function refreshVoiceSummaries(){
  var body=call.querySelector('#autoCallBody'),status=call.querySelector('#edgeReadyStatus');
  var text=body.classList.contains('mode-checking')?'音源檢查中…':body.classList.contains('mode-edge')?'Edge 固定語音':body.classList.contains('mode-browser')?'網頁合成語音':'關閉';
  if(body.classList.contains('mode-edge')){if(status.classList.contains('is-ready'))text+=' · Ready';else if(status.classList.contains('is-missing'))text+=' · 缺少音源';else if(status.classList.contains('is-error'))text+=' · 檢查／播放失敗';}
  callSummary.textContent=text;
  if(status.textContent.trim()==='Edge 固定語音')status.setAttribute('data-preview-empty-status','');else status.removeAttribute('data-preview-empty-status');
  var source=assets.querySelector('#localVoiceSummary');assetSummary.textContent=source.textContent.split('\n')[0].replace('本機音源 ','').trim()||'尚未檢查';
 }
 var statusObserver=new MutationObserver(refreshVoiceSummaries);
 statusObserver.observe(call.querySelector('#autoCallBody'),{attributes:true,attributeFilter:['class']});
 statusObserver.observe(call.querySelector('#edgeReadyStatus'),{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});
 statusObserver.observe(assets.querySelector('#localVoiceSummary'),{childList:true,characterData:true,subtree:true});refreshVoiceSummaries();
 var nav=element('nav','preview-category-grid');nav.setAttribute('aria-label','管理分類');home.appendChild(nav);
 var detail=element('div','preview-admin-detail');detail.id='previewAdminDetail';detail.hidden=true;
 var detailHead=element('div','preview-detail-head'),back=element('button','preview-detail-back','‹ 返回控制台'),title=element('h2','');back.type='button';back.id='previewAdminBackBtn';title.id='previewAdminDetailTitle';detailHead.appendChild(back);detailHead.appendChild(title);detail.appendChild(detailHead);
 var entries=[];
 [['players','球員與場次','adminPlayersBody'],['courts','場地設定','adminCourtsBody'],['settings','系統設定','adminDataBody']].forEach(function(entry){
  var pane=card(entry[2]);heading(pane,entry[1],true);pane.hidden=true;pane.setAttribute('data-preview-category',entry[0]);detail.appendChild(pane);
  var button=element('button','preview-category-entry');button.type='button';button.id='previewCategory'+entry[0];button.setAttribute('aria-controls','previewAdminDetail');button.setAttribute('aria-expanded','false');button.appendChild(element('span','',entry[1]));button.appendChild(element('span','preview-category-arrow','›'));
  button.onclick=function(){home.hidden=true;detail.hidden=false;title.textContent=entry[1];entries.forEach(function(e){e.pane.hidden=e.pane!==pane;e.button.setAttribute('aria-expanded',String(e.button===button));});document.querySelector('#floatPanel .panel-body').scrollTop=0;};
  nav.appendChild(button);entries.push({button:button,pane:pane});
 });
 back.onclick=function(){detail.hidden=true;home.hidden=false;entries.forEach(function(e){e.pane.hidden=true;e.button.setAttribute('aria-expanded','false');});document.querySelector('#floatPanel .panel-body').scrollTop=0;};
 var data=detail.querySelector('#adminDataBody');
 var dataTitle=element('h3','preview-data-title','資料工具');data.insertBefore(dataTitle,data.querySelector('.data-grid'));
 var display=data.querySelector('.preview-settings-inner');
 var groups=Array.from(display.children);
 groups.forEach(function(group){
  if(group.classList.contains('compact-state-row'))group.classList.add('preview-setting-field');
 });
 tools.insertBefore(home,tools.firstChild);tools.insertBefore(detail,home.nextSibling);
 document.getElementById('floatPanel').classList.add('preview-admin-v3','preview-status-layout');
 window.PreviewAdminLayout={home:home,detail:detail};
 if(location.search.indexOf('admin-compare=1')<0){
  var panel=document.getElementById('floatPanel');panel.classList.add('preview-tabbed-layout');
  var tabs=element('nav','status-tabs');tabs.id='statusAdminTabs';tabs.setAttribute('aria-label','控制台分類');
  var tabEntries=[],route='today',settingsRoute='courts',panes={};
  // 新 iPad：左側選單版面；其他裝置維持上方分頁。
  var useSideMenu=document.documentElement.classList.contains('modernIpad'),sideRoute=null,refreshSide=null;
  entries.forEach(function(entry){panes[entry.pane.getAttribute('data-preview-category')]=entry.pane;});
  [['today','聚會'],['players','球員'],['voice','語音'],['settings','設定']].forEach(function(item){
   var button=element('button','',item[1]);button.type='button';button.id='statusTab'+item[0];button.onclick=function(){showTab(item[0]);};tabs.appendChild(button);tabEntries.push({key:item[0],button:button});
  });
  tools.insertBefore(tabs,home);nav.hidden=true;detailHead.hidden=true;
  var settingsNav=element('nav','status-settings-nav');settingsNav.hidden=true;settingsNav.id='statusSettingsNav';
  [['courts','場地'],['settings','系統與資料']].forEach(function(item){var button=element('button','',item[1]);button.type='button';button.id='statusSetting'+item[0];button.onclick=function(){settingsRoute=item[0];showTab('settings');};settingsNav.appendChild(button);});detail.insertBefore(settingsNav,detail.firstChild);
  sessionHead.querySelector('h2').textContent='目前聚會';rosterStatus.hidden=true;operationsTitle.hidden=true;
  var metrics=element('div','status-metrics'),metricValues={};metrics.setAttribute('aria-live','polite');
  [['roster','名單','users'],['voice','音源','volume-2'],['courts','場地','grid-2x2']].forEach(function(item){
   var cell=element('button','status-metric'),icon=element('img');cell.type='button';cell.id='statusTile'+item[0];icon.src='./vendor/lucide/'+item[2]+'.svg';icon.alt='';icon.width=24;icon.height=24;
   cell.appendChild(icon);cell.appendChild(element('span','status-metric-label',item[1]));var value=element('strong','');value.id='statusMetric'+item[0];if(item[0]==='roster'){value.classList.add('status-roster-value');value.appendChild(element('span','status-roster-mark'));value.appendChild(element('span','status-roster-count'));}if(item[0]==='voice'){value.classList.add('status-baseline-value');value.appendChild(element('span','status-value-text'));}if(item[0]==='courts'){value.classList.add('status-court-value','status-baseline-value');value.appendChild(element('span','status-court-main'));value.appendChild(element('span','status-court-sub'));}cell.appendChild(value);metricValues[item[0]]=value;metrics.appendChild(cell);
  });session.insertBefore(metrics,session.querySelector('#updateTodayRosterBtn'));
  var nextStep=element('button','status-next-step'),nextMeta=element('span','status-next-meta'),nextMetaWord=element('span','status-next-word'),nextMetaCount=element('span','status-next-count'),nextText=element('span','status-next-text'),nextTitle=element('span','status-next-title'),nextSub=element('span','status-next-sub'),nextArrow=element('span','status-next-arrow','→'),nextAction=null;
  nextMeta.appendChild(nextMetaWord);nextMeta.appendChild(nextMetaCount);nextStep.type='button';nextStep.id='statusNextStep';nextArrow.setAttribute('aria-hidden','true');nextText.appendChild(nextTitle);nextText.appendChild(nextSub);nextStep.appendChild(nextMeta);nextStep.appendChild(nextText);nextStep.appendChild(nextArrow);
  nextStep.onclick=function(){if(nextAction)nextAction();};metrics.insertBefore(nextStep,metrics.firstChild);
  function openRoster(){update.click();}
  function openVoice(){showTab('voice');var toggle=document.getElementById('previewAssetsToggle');if(toggle&&toggle.getAttribute('aria-expanded')!=='true')toggle.click();}
  function openCourts(){settingsRoute='courts';showTab('settings');}
  document.getElementById('statusTileroster').onclick=openRoster;document.getElementById('statusTilevoice').onclick=openVoice;document.getElementById('statusTilecourts').onclick=openCourts;
  var update=session.querySelector('#updateTodayRosterBtn');update.textContent='更新今日名單 ›';update.hidden=true;
  var modes=element('div','status-session-settings'),modeField=element('label','','排場模式'),modeSelect=element('select');modeSelect.id='statusArrangeMode';
  [['free','自由暢打'],['auto','自動排場'],['rotate','輪換拆組']].forEach(function(item){var option=element('option','',item[1]);option.value=item[0];modeSelect.appendChild(option);});
  modeSelect.onchange=function(){today.querySelector('#'+modeSelect.value+'ModeBtn').click();};modeField.appendChild(modeSelect);modes.appendChild(modeField);
  var voiceField=element('div','status-mode-field');voiceField.appendChild(element('span','','自動呼叫'));var voiceLink=element('button','');voiceLink.type='button';voiceLink.id='statusVoiceMode';voiceLink.onclick=function(){showTab('voice');};voiceField.appendChild(voiceLink);modes.appendChild(voiceField);quick.insertBefore(modes,today);
  var avoidBox=buildAvoidBox();quick.insertBefore(avoidBox.node,today);
  today.querySelector('.today-mode-control').hidden=true;
  function textIfChanged(node,text){if(node.textContent!==text)node.textContent=text;}
  function refreshSession(){
   var state=window.__badmintonIpadV1.getState(),count=state.players.filter(function(p){return p.isActive!==false;}).length;
   var rosterValue=metricValues.roster;rosterValue.classList.toggle('is-loaded',count>0);textIfChanged(rosterValue.firstChild,count?'✓':'✗');textIfChanged(rosterValue.lastChild,count+' 人');
   if(rosterValue.getAttribute('aria-label')!==(count?'已載入 '+count+' 人':'尚無名單'))rosterValue.setAttribute('aria-label',count?'已載入 '+count+' 人':'尚無名單');rosterValue.firstChild.setAttribute('aria-hidden','true');
   var source=assets.querySelector('#localVoiceSummary').textContent;
   textIfChanged(metricValues.voice.firstChild,/Missing/.test(source)?'缺少音源':/Ready/.test(source)?'Ready':'檢查中');
   var courtCount=Number(state.settings.courtCount),nextCount=Number(state.settings.nextCount);
   textIfChanged(metricValues.courts.firstChild,String(courtCount));textIfChanged(metricValues.courts.lastChild,'x'+nextCount);
   if(metricValues.courts.getAttribute('aria-label')!==courtCount+' 面場，預備 '+nextCount+' 組')metricValues.courts.setAttribute('aria-label',courtCount+' 面場，預備 '+nextCount+' 組');
   var pending=[];
   if(!count)pending.push({title:'更新今日名單',sub:'尚無名單，排場前要先載入球員',run:openRoster});
   if(/Missing/.test(source)&&call.querySelector('#autoCallBody').classList.contains('mode-edge'))pending.push({title:'補齊本機音源',sub:'缺少音源，Edge 呼叫無法播報',run:openVoice});
   var first=pending[0];nextAction=first?first.run:null;nextStep.classList.toggle('is-done',!first);nextStep.setAttribute('aria-disabled',String(!first));
   textIfChanged(nextMetaWord,first?'下一步':'狀態');textIfChanged(nextMetaCount,first?'還有 '+pending.length+' 項':'');textIfChanged(nextTitle,first?first.title:'準備完成');
   textIfChanged(nextSub,first?first.sub:courtCount+' 面場・預備 '+nextCount+' 組');
   metrics.classList.toggle('helpers-off',state.settings.helperTextEnabled===false);start.classList.toggle('helpers-off',state.settings.helperTextEnabled===false);
   [['roster','名單'],['voice','音源'],['courts','場地']].forEach(function(item){var tile=document.getElementById('statusTile'+item[0]),label=item[1]+'：'+(metricValues[item[0]].getAttribute('aria-label')||metricValues[item[0]].textContent);if(tile.getAttribute('aria-label')!==label)tile.setAttribute('aria-label',label);});
   modeSelect.value=!state.settings.autoArrangeMode?'free':state.settings.rotateGroups?'rotate':'auto';
   avoidBox.refresh(state);
   var body=call.querySelector('#autoCallBody');textIfChanged(voiceLink,body.classList.contains('mode-edge')?'Edge 固定語音':body.classList.contains('mode-browser')?'網頁合成語音':body.classList.contains('mode-checking')?'檢查中…':'關閉');
   if(refreshSide)refreshSide(state,count,courtCount,nextCount,source,!!first);
  }
  function showTab(key){
   if(sideRoute){sideRoute(key==='players'?'roster':key==='settings'?(settingsRoute==='courts'?'courts':'system'):key);return;}
   route=key;home.hidden=key==='players'||key==='settings';detail.hidden=!home.hidden;top.hidden=key!=='today';voice.hidden=key!=='voice';settingsNav.hidden=key!=='settings';
   Object.keys(panes).forEach(function(p){panes[p].hidden=!(key==='players'&&p==='players'||key==='settings'&&p===settingsRoute);});
   tabEntries.forEach(function(item){item.button.setAttribute('aria-current',item.key===key?'page':'false');});
   Array.from(settingsNav.children).forEach(function(button){button.setAttribute('aria-pressed',String(button.id==='statusSetting'+settingsRoute));});
   document.querySelector('#floatPanel .panel-body').scrollTop=0;refreshSession();
  }
  var sessionObserver=new MutationObserver(refreshSession);
  sessionObserver.observe(assets.querySelector('#localVoiceSummary'),{childList:true,subtree:true,characterData:true});
  sessionObserver.observe(call.querySelector('#autoCallBody'),{attributes:true,attributeFilter:['class']});
  sessionObserver.observe(today.querySelector('.mode-row'),{subtree:true,attributes:true,attributeFilter:['class']});
  sessionObserver.observe(document.getElementById('courtRow'),{childList:true});
  var courtModes=panes.courts&&panes.courts.querySelector('#courtModeControls');
  if(courtModes){var courtModeLabel=element('div','compact-row-label status-court-count-label','場地數量');courtModes.insertBefore(courtModeLabel,courtModes.querySelector('.mode-row'));
   [['use2x2Btn','2 面場'],['use3x3Btn','3 面場'],['use4x4Btn','4 面場']].forEach(function(item){var b=courtModes.querySelector('#'+item[0]);if(b)b.textContent=item[1];});
   sessionObserver.observe(courtModes,{subtree:true,attributes:true,attributeFilter:['class']});}
  var nextCounts=panes.courts&&panes.courts.querySelector('#nextCountControls');if(nextCounts)sessionObserver.observe(nextCounts,{subtree:true,attributes:true,attributeFilter:['class']});
  var settingToggles=[];
  Array.from(display.querySelectorAll('.compact-state-row')).forEach(function(row){
   var original=Array.from(row.querySelectorAll('button'));if(original.length!==2)return;
   var label=row.querySelector('.compact-row-label').textContent,button=element('button','status-toggle');button.type='button';button.setAttribute('aria-label',label);button.setAttribute('data-setting-label',label);
   original.forEach(function(b){b.hidden=true;});row.querySelector('.compact-row-label').hidden=true;row.appendChild(button);
   function selected(){return original[1].classList.contains('active')||original[1].getAttribute('aria-pressed')==='true';}
   function refresh(){var on=selected(),helpers=window.__badmintonIpadV1.getState().settings.helperTextEnabled!==false;button.setAttribute('aria-pressed',String(on));button.disabled=original[1].disabled;button.textContent=useSideMenu?label:(helpers&&on?'✓ ':'')+label+(helpers?(on?'・已開啟':'・已關閉'):'');}
   button.onclick=function(){original[selected()?0:1].click();settingToggles.forEach(function(refresh){refresh();});};
   var observer=new MutationObserver(refresh);original.forEach(function(b){observer.observe(b,{attributes:true,attributeFilter:['class','aria-pressed','disabled']});});settingToggles.push(refresh);row.classList.add('status-single-toggle');refresh();
  });
  function settingRow(id){return display.querySelector('#'+id).closest('.compact-state-row');}
  function infoCard(title,nodes){
   var section=element('section','status-info-card');section.setAttribute('aria-label',title);section.appendChild(element('h3','status-info-title',title));
   nodes.forEach(function(node){section.appendChild(node);});display.appendChild(section);
  }
  infoCard('上場提示',[settingRow('callEffectOnBtn'),display.querySelector('.effect-grid')]);
  infoCard('球員姓名',[display.querySelector('#playerNameScaleSelect').closest('.player-text-grid')]);
  var moduleFields=display.querySelector('#courtEntryAnimationModuleSelect').closest('.player-text-grid');moduleFields.classList.add('status-module-fields');infoCard('上場特效',[settingRow('courtEntryAnimationOnBtn'),moduleFields]);
  var manual=display.querySelector('.status-toggle[data-setting-label="手動移動動畫"]');
  var dragToggle=display.querySelector('.status-toggle[data-setting-label="按住拖動貼紙"]');
  if(manual)infoCard('手動操作',[manual,dragToggle].filter(Boolean).map(function(b){return b.closest('.compact-state-row');}));
  infoCard('介面提示',[settingRow('helperTextOnBtn')]);
  var themeRow=element('div','status-theme-options'),themeButtons=[];
  [['','預設','#ecfeff','#0f766e','#6d28d9'],['a','A 暖橘底＋青綠','#fff7ed','#0f766e','#ea580c'],['b','B 深藍高對比','#f8fafc','#0f172a','#0369a1'],['c','C 深色看板','#020617','#0f766e','#f97316'],['d','D 靛藍＋活力橘','#eef2ff','#4f46e5','#ea580c'],['e','E 皇家藍＋活動橘','#fff7ed','#1d4ed8','#ea580c'],['f','F 午夜藍＋琥珀','#fffbeb','#1e3a8a','#d97706']].forEach(function(item){
   var b=element('button','status-theme-option');b.type='button';b.setAttribute('data-theme',item[0]);
   var dots=element('span','status-theme-dots');dots.setAttribute('aria-hidden','true');item.slice(2).forEach(function(c){var d=element('span','status-theme-dot');d.style.background=c;dots.appendChild(d);});
   b.appendChild(dots);b.appendChild(element('span','status-theme-name',item[1]));
   b.onclick=function(){window.__badmintonIpadV1.savePreviewSettings({colorTheme:item[0]});applyColorTheme(item[0]);};themeRow.appendChild(b);themeButtons.push(b);
  });
  function applyColorTheme(theme){var html=document.documentElement;['a','b','c','d','e','f'].forEach(function(t){html.classList.toggle('theme-'+t,t===theme);});themeButtons.forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-theme')===theme));});}
  applyColorTheme(String(window.__badmintonIpadV1.getState().settings.colorTheme||''));
  // 排場外觀：版面、底圖、貼紙、工具列，各自可調；「一鍵搭配」只是一次設好下面的選項。
  var lookApi=window.__badmintonIpadV1,lookBox=element('div','look-options'),lookButtons=[];
  var LOOKS=[['lookLayout','版面',[['','原本'],['big','場地加大'],['split','左右分區']]],['lookCourt','場地底圖',[['','原本'],['green','綠色球場'],['blue','藍色球場'],['wood','木地板']]],['lookNet','球網',[['','不顯示'],['on','顯示']]],['lookSticker','人員貼紙',[['','原本'],['card','白色名牌'],['pill','彩色膠囊'],['outline','白邊貼紙'],['tilt','白邊歪斜']]],['lookBar','工具列',[['','浮動'],['side','右側固定'],['bottom','下方固定']]],['lookDown','下場按鈕',[['','輪流顯示'],['fixed','一直顯示']]]];
  var PRESETS=[['原本',['','','','','','']],['綠色球場',['big','green','on','card','bottom','fixed']],['深色球館',['big','blue','on','pill','bottom','fixed'],'c'],['木地板',['big','wood','on','tilt','bottom','fixed']]];
  function lookGroup(title,choices){var group=element('div','look-group');group.setAttribute('role','group');group.setAttribute('aria-label',title);group.appendChild(element('div','look-group-title',title));var row=element('div','look-choices');choices.forEach(function(b){row.appendChild(b);});group.appendChild(row);lookBox.appendChild(group);}
  function lookButton(text,save){var b=element('button','look-choice',text);b.type='button';b.disabled=!lookApi.boardLookSupported();b.onclick=function(){save();lookApi.applyBoardLook();refreshLook();};return b;}
  function refreshLook(){var settings=lookApi.getState().settings;lookButtons.forEach(function(item){item.button.setAttribute('aria-pressed',String(item.test(settings)));});}
  if(!lookApi.boardLookSupported())lookBox.appendChild(element('p','look-note','以下外觀選項只在新 iPad 使用，這台維持原本畫面。'));
  lookGroup('一鍵搭配',PRESETS.map(function(preset){
   var b=lookButton(preset[0],function(){var values={};LOOKS.forEach(function(look,i){values[look[0]]=preset[1][i];});if(preset[2])values.colorTheme=preset[2];lookApi.savePreviewSettings(values);applyColorTheme(String(lookApi.getState().settings.colorTheme||''));});
   lookButtons.push({button:b,test:function(s){return LOOKS.every(function(look,i){return String(s[look[0]]||'')===preset[1][i];})&&(!preset[2]||s.colorTheme===preset[2]);}});return b;}));
  var lookPreview=element('div','look-preview');lookPreview.setAttribute('aria-hidden','true');[['小明','#bfdbfe'],['小華','#fecaca'],['Amy','#fde68a'],['Kevin','#bbf7d0']].forEach(function(p){var c=element('div','look-chip',p[0]);c.style.setProperty('--player-color',p[1]);lookPreview.appendChild(c);});lookBox.appendChild(lookPreview);
  LOOKS.forEach(function(look){lookGroup(look[1],look[2].map(function(option){
   var b=lookButton(option[1],function(){var values={};values[look[0]]=option[0];lookApi.savePreviewSettings(values);});b.setAttribute('data-look',look[0]+':'+option[0]);
   lookButtons.push({button:b,test:function(s){return String(s[look[0]]||'')===option[0];}});return b;}));});
  refreshLook();themeRow.addEventListener('click',refreshLook);
  infoCard('系統配色',[themeRow,lookBox]);
  // 手機遙控下場：顯示配對 QR code；配對碼永久有效，可更換讓舊手機失效。
  var remoteApi=window.__badmintonIpadV1.courtRemote,remoteBox=element('div','status-remote');
  function drawRemote(){
   remoteBox.innerHTML='';var url=remoteApi.url();drawRemote.url=url;
   if(!url){remoteBox.appendChild(element('p','status-remote-note','球友用手機掃描 QR code，就能遠端讓 1～4 號場下場。'));var on=element('button','status-remote-btn','啟用手機遙控');on.type='button';on.onclick=function(){remoteApi.enable();drawRemote();};remoteBox.appendChild(on);return;}
   var qr=element('div','status-remote-qr');qr.setAttribute('aria-label','手機遙控 QR code');remoteBox.appendChild(qr);
   function paint(){if(!window.qrcode)return;var q=window.qrcode(0,'M');q.addData(url);q.make();var img=document.createElement('img');img.alt='手機遙控 QR code';img.src=q.createDataURL(5,2);qr.innerHTML='';qr.appendChild(img);}
   if(window.qrcode)paint();else{var sc=document.createElement('script');sc.src='./vendor/qrcode-generator.js?v=2.15.1';sc.onload=paint;document.body.appendChild(sc);}
   var side=element('div','status-remote-side');side.appendChild(element('p','status-remote-note','手機掃描後即可遙控下場，掃一次可一直使用。'));
   var status=element('p','status-remote-status');side.appendChild(status);
   function showStatus(){var st=remoteApi.status();status.textContent=st==='online'?'● 已連線':st==='error'?'● 無法連線，請檢查網路':'● 連線中…';status.setAttribute('data-status',st);}
   showStatus();drawRemote.showStatus=showStatus;
   var renew=element('button','status-remote-btn secondary','更換配對碼');renew.type='button';renew.onclick=function(){if(window.confirm('更換配對碼後，已配對的手機會失效，需要重新掃描。確定更換？')){remoteApi.renew();drawRemote();}};side.appendChild(renew);
   remoteBox.appendChild(side);
  }
  drawRemote();
  setInterval(function(){if(remoteApi.url()!==drawRemote.url)drawRemote();else if(drawRemote.url&&drawRemote.showStatus)drawRemote.showStatus();},2000);
  infoCard('手機遙控',[remoteBox]);
  infoCard('畫面方向',[settingRow('portraitAdminModeOnBtn')]);
  var dataCard=element('section','status-data-card');dataCard.setAttribute('aria-label','資料工具');dataCard.appendChild(dataTitle);dataCard.appendChild(data.querySelector('.data-grid'));var dangerRow=data.querySelector('.danger-row');if(dangerRow)dataCard.appendChild(dangerRow);data.appendChild(dataCard);
  new MutationObserver(function(){settingToggles.forEach(function(refresh){refresh();});}).observe(document.body,{attributes:true,attributeFilter:['class']});
  var autoBody=call.querySelector('#autoCallBody'),oldModes=autoBody.querySelector('.three-state-row'),modeButtons=Array.from(oldModes.children),sliderGroup=element('div','status-voice-slider');
  oldModes.hidden=true;var labels=element('div','status-slider-labels'),slider=element('input');slider.type='range';slider.min='0';slider.max='2';slider.step='1';slider.id='statusVoiceSlider';slider.setAttribute('aria-label','自動呼叫模式');
  var names=['關閉','Edge 模式','網頁音模式'],labelButtons=[],pill=element('span','status-slider-pill');pill.setAttribute('aria-hidden','true');
  function previewMode(index){pill.style.transform='translateX('+(index*100)+'%)';slider.setAttribute('aria-valuetext',names[index]);labelButtons.forEach(function(b,i){b.setAttribute('aria-pressed',String(i===index));});}
  function commitMode(index){
   if(modeButtons[index].disabled){refreshSlider();return;}
   // A range drag is not a button tap: bypass the panel's post-scroll click guard.
   var api=window.__badmintonIpadV1;
   if(index===1){previewMode(1);sliderGroup.classList.add('is-pending');api.enableAutoCallWithEdgeCheck();}else if(index===2)api.enableBrowserAutoCall();else api.disableAutoCall();
   refreshSlider();
  }
  labels.setAttribute('aria-hidden','true');names.forEach(function(name){var b=element('button','',name);b.type='button';b.tabIndex=-1;labels.appendChild(b);labelButtons.push(b);});labels.appendChild(pill);sliderGroup.appendChild(labels);sliderGroup.appendChild(slider);autoBody.insertBefore(sliderGroup,oldModes);
  slider.onchange=function(){commitMode(Number(slider.value));};
  slider.oninput=function(){previewMode(Number(slider.value));};
  function refreshSlider(){
   var checking=autoBody.classList.contains('mode-checking'),index=autoBody.classList.contains('mode-browser')?2:(checking||autoBody.classList.contains('mode-edge'))?1:0;
   slider.value=String(index);slider.disabled=modeButtons.some(function(b){return b.disabled;});sliderGroup.classList.toggle('is-disabled',slider.disabled);sliderGroup.classList.toggle('is-pending',checking);previewMode(index);
   labelButtons.forEach(function(b){b.disabled=slider.disabled;});
  }
  var sliderObserver=new MutationObserver(refreshSlider);sliderObserver.observe(autoBody,{attributes:true,attributeFilter:['class']});modeButtons.forEach(function(b){sliderObserver.observe(b,{attributes:true,attributeFilter:['disabled']});});refreshSlider();
  if(!window.__badmintonIpadV1.isLegacyIpadRuntime()){
   var gapField=element('div','status-edge-gap'),gapLabel=element('label','','姓名間隔'),gapSelect=element('select');gapSelect.id='previewEdgeNameGapSelect';gapLabel.htmlFor=gapSelect.id;gapField.appendChild(gapLabel);
   [0,30,60,90,150].forEach(function(value){var option=element('option','',value+' ms');option.value=String(value);gapSelect.appendChild(option);});
   gapSelect.value=String(window.__badmintonIpadV1.edgeNameGapMs('edge'));gapSelect.onchange=function(){window.__badmintonIpadV1.savePreviewSettings({modernEdgeNameGapMs:Number(gapSelect.value)});};gapField.appendChild(gapSelect);call.querySelector('.edge-settings').insertBefore(gapField,call.querySelector('#edgeTestBtn'));
  }
  var playersPane=panes.players;
  if(playersPane){
   playersPane.classList.add('status-players');
   ['#adminDetailNav','#hidePlayerDetailBtn','#hideGamesDetailBtn'].forEach(function(sel){var n=playersPane.querySelector(sel);if(n)n.hidden=true;});
   var playerGrid=element('div','status-players-grid');
   function playerCard(titleNode,rows,headAction){var c=element('section','status-player-card');if(typeof titleNode==='string')titleNode=element('h3','status-info-title',titleNode);else titleNode.classList.add('status-info-title');var head=element('div','status-player-head');head.appendChild(titleNode);if(headAction){var a=document.getElementById(headAction);if(a)head.appendChild(a);}c.appendChild(head);rows.forEach(function(r){c.appendChild(r);});playerGrid.appendChild(c);return c;}
   function row(cls,ids){var r=element('div',cls);ids.forEach(function(id){var n=document.getElementById(id);if(n)r.appendChild(n);});return r;}
   playerCard('新增球員',[row('status-player-row',['newPlayerInput','addPlayerBtn'])]);
   playerCard(document.getElementById('sharedColorLabel'),[document.getElementById('newPlayerColorGrid')]);
   playerCard('已選球員',[row('status-player-row status-player-row-mark',['renamePlayerInput','renamePlayerBtn','markPlayerBtn'])],'deletePlayerBtn');
   playerCard('場次',[row('status-games-row',['plusGameBtn','minusGameBtn','zeroPlayerBtn'])],'resetAllGamesBtn');
   playersPane.querySelector('#adminPlayersBody').insertBefore(playerGrid,playersPane.querySelector('#playerDetailView'));
   ['#playerDetailView','#gamesDetailView'].forEach(function(sel){var n=playersPane.querySelector(sel);if(n)n.hidden=true;});
  }
  if(useSideMenu)buildSideMenu();else buildVoiceSynth(voice);
  showTab('today');window.StatusAdmin={showTab:showTab};
  // 分開排：只在輪換拆組顯示；名單只出現在控制台，排場畫面不顯示。
  function buildAvoidBox(){
   var api=window.__badmintonIpadV1,box=element('section','avoid-box'),list=element('div','avoid-list'),editor=element('div','avoid-editor'),add=element('button','avoid-add','＋ 新增分開排'),drawn='',draft=null,open=false;
   var head=element('button','avoid-head'),count=element('span','avoid-count'),body=element('div','avoid-body');
   box.id='avoidBox';box.setAttribute('aria-label','分開排');add.type='button';add.id='avoidAddBtn';editor.hidden=true;
   head.type='button';head.id='avoidHead';head.appendChild(element('span','avoid-title','分開排'));head.appendChild(count);body.id='avoidBody';head.setAttribute('aria-controls','avoidBody');
   body.appendChild(list);body.appendChild(editor);body.appendChild(add);box.appendChild(head);box.appendChild(body);
   function fold(next){open=next;body.hidden=!open;head.setAttribute('aria-expanded',String(open));}
   head.onclick=function(){if(open&&draft){draft=null;draw();}fold(!open);};fold(false);
   function rules(){return api.getState().settings.avoidRules||[];}
   function names(){var seen=[];api.getState().players.forEach(function(p){if(p.isActive!==false&&seen.indexOf(p.name)<0)seen.push(p.name);});return seen;}
   function button(text,cls,run){var b=element('button',cls,text);b.type='button';b.onclick=run;return b;}
   function save(next){draft=null;api.setAvoidRules(next);draw();}
   function edit(name){var rule=rules().filter(function(r){return r.name===name;})[0];draft={from:rule?name:'',name:name||'',avoid:rule?rule.avoid.slice():[]};draw();}
   function draw(){
    var present=names();count.textContent=rules().length?rules().length+' 組':'未設定';list.textContent='';editor.textContent='';editor.hidden=!draft;add.hidden=!!draft;list.hidden=!!draft;
    if(!draft){
     if(!rules().length)list.appendChild(element('p','avoid-note','還沒有設定。例如：A 和 B、C 分開排，不會排在同一面場。'));
     rules().forEach(function(rule){
      var row=element('div','avoid-row'),text=element('div','avoid-text');text.appendChild(element('strong','',rule.name));
      text.appendChild(document.createTextNode(' 和 '+rule.avoid.join('、')+' 分開排'));if(present.indexOf(rule.name)<0)text.appendChild(element('span','avoid-away','（今天不在名單）'));
      var change=button('修改','',function(){edit(rule.name);}),remove=button('刪除','avoid-remove',function(){save(rules().filter(function(r){return r.name!==rule.name;}));});
      change.setAttribute('aria-label','修改 '+rule.name);remove.setAttribute('aria-label','刪除 '+rule.name);row.appendChild(text);row.appendChild(change);row.appendChild(remove);list.appendChild(row);
     });
     return;
    }
    var label=element('label','avoid-label','選一位球員（排不開時，他會多等）'),select=element('select');select.id='avoidOwnerSelect';select.appendChild(new Option('請選擇',''));
    var owners=draft.from&&present.indexOf(draft.from)<0?[draft.from].concat(present):present;owners.forEach(function(n){select.appendChild(new Option(n,n));});select.value=draft.name;
    select.onchange=function(){var name=select.value,had=!draft.from&&rules().filter(function(r){return r.name===name;})[0];draft.name=name;if(had){draft.from=name;draft.avoid=had.avoid.slice();}draft.avoid=draft.avoid.filter(function(n){return n!==name;});draw();};
    label.appendChild(select);editor.appendChild(label);
    if(draft.name){
     editor.appendChild(element('div','avoid-label','和誰分開（可多選）'));var chips=element('div','avoid-chips');
     draft.avoid.filter(function(n){return present.indexOf(n)<0;}).concat(present).forEach(function(n){
      if(n===draft.name)return;var chip=button(n,'avoid-chip',function(){var at=draft.avoid.indexOf(n);if(at<0)draft.avoid.push(n);else draft.avoid.splice(at,1);chip.setAttribute('aria-pressed',String(at<0));done.disabled=!draft.avoid.length;});
      chip.setAttribute('aria-pressed',String(draft.avoid.indexOf(n)>=0));chips.appendChild(chip);
     });editor.appendChild(chips);
    }
    var foot=element('div','avoid-foot'),done=button('儲存','primary',function(){
     var next=rules().filter(function(r){return r.name!==draft.name&&r.name!==draft.from;});next.push({name:draft.name,avoid:draft.avoid.slice()});save(next);
    });done.id='avoidSaveBtn';done.disabled=!draft.name||!draft.avoid.length;
    foot.appendChild(button('取消','',function(){draft=null;draw();}));foot.appendChild(done);editor.appendChild(foot);
   }
   add.onclick=function(){edit('');};
   return {node:box,refresh:function(state){
    var on=!!state.settings.autoArrangeMode&&state.settings.rotateGroups===true,mark=JSON.stringify([rules(),names()]);
    if(box.hidden!==!on)box.hidden=!on;
    if(mark!==drawn&&!draft){drawn=mark;draw();}
   }};
  }
  // Edge 合成選項：新 iPad 放在左側選單的「語音」，手機與電腦放在「語音」分頁；舊 iPad 沒有。
  function buildVoiceSynth(place){
   if(!window.__badmintonIpadV1.voiceSynthSupported())return;
   function wrap(cls,nodes){var w=element('div',cls);nodes.forEach(function(n){w.appendChild(n);});return w;}
   var synthApi=window.__badmintonIpadV1,synthDraft=synthApi.normalizeVoiceSynth(synthApi.getState().settings.voiceSynth),synthButtons=[],synthWorking=false;
   var synthNote=element('div','side-synth-note');synthNote.id='voiceSynthNote';synthNote.setAttribute('role','status');
   function synthReport(text){synthNote.textContent=text;}
   function synthGroup(field,title){
    var row=wrap('look-choices',synthApi.voiceSynthChoices[field].map(function(choice){
     var b=element('button','look-choice',choice[1]);b.type='button';b.setAttribute('data-synth',field+':'+choice[0]);
     b.onclick=function(){synthDraft[field]=choice[0];synthReport('');refreshSynth();};synthButtons.push({button:b,field:field,id:choice[0]});return b;
    })),group=wrap('look-group',[element('div','look-group-title',title),row]);
    group.setAttribute('role','group');group.setAttribute('aria-label',title);return group;
   }
   function synthButton(id,text,cls,run){var b=element('button',cls,text);b.type='button';b.id=id;b.onclick=function(){if(synthWorking)return;synthWorking=true;refreshSynth();Promise.resolve(run()).catch(function(err){console.error(err);synthReport('沒有完成，請再試一次。');}).then(function(){synthWorking=false;refreshSynth();});};return b;}
   var synthZh=synthButton('voiceSynthPreviewZh','試聽中文','',function(){return synthApi.previewVoiceSynth(synthDraft,'zh-TW',synthReport);});
   var synthEn=synthButton('voiceSynthPreviewEn','試聽英文','',function(){return synthApi.previewVoiceSynth(synthDraft,'en-US',synthReport);});
   var synthApply=synthButton('voiceSynthApply','套用並重新合成','primary',function(){return synthApi.applyVoiceSynth(synthDraft,synthReport);});
   function refreshSynth(){
    var saved=synthApi.normalizeVoiceSynth(synthApi.getState().settings.voiceSynth),same=true;
    synthButtons.forEach(function(item){item.button.setAttribute('aria-pressed',String(synthDraft[item.field]===item.id));item.button.disabled=synthWorking;if(saved[item.field]!==synthDraft[item.field])same=false;});
    synthZh.disabled=synthEn.disabled=synthWorking;synthApply.disabled=synthWorking||same;
    synthApply.textContent=synthWorking?'處理中…':same?'目前使用中':'套用並重新合成';
   }
   var synthCard=wrap('status-info-card side-look side-synth',[element('h3','status-info-title','合成選項'),element('p','side-note','Edge 固定語音的聲音。先試聽，滿意再套用；需要網路，全部合成好才會換。'),
    wrap('look-options',[synthGroup('zhVoice','中文聲音'),synthGroup('zhRate','中文語速'),synthGroup('enVoice','英文聲音'),synthGroup('enRate','英文語速'),synthGroup('pitch','音調')]),
    wrap('side-synth-actions',[synthZh,synthEn,synthApply]),synthNote]);synthCard.setAttribute('aria-label','合成選項');place.appendChild(synthCard);
   refreshSynth();
  }
  // 只搬動既有的卡片與按鈕，事件與設定都沿用原本的。
  function buildSideMenu(){
   var byId=function(id){return document.getElementById(id);},pages={},columns={},buttons={};
   var layout=element('div','side-layout'),menu=element('nav','side-nav status-info-card'),content=element('div','side-pages');
   panel.classList.add('side-menu-layout');menu.id='sideMenu';menu.setAttribute('aria-label','控制台分類');
   [['today','聚會'],['roster','名單'],['voice','語音'],['courts','場地'],['look','外觀'],['system','系統']].forEach(function(item){
    var b=element('button','',item[1]);b.type='button';b.id='sideMenu'+item[0];b.onclick=function(){sideRoute(item[0]);};menu.appendChild(b);buttons[item[0]]=b;
    var page=element('div','side-page');page.id='sidePage'+item[0];content.appendChild(page);pages[item[0]]=page;
    columns[item[0]]=[page.appendChild(element('div','side-column')),page.appendChild(element('div','side-column'))];
   });
   // 先放進頁面，後面才能用 id 找到搬過來的按鈕。
   layout.appendChild(menu);layout.appendChild(content);tools.insertBefore(layout,tabs);
   function sideCard(place,title,nodes,cls){
    var c=element('section','status-info-card'+(cls?' '+cls:''));c.setAttribute('aria-label',title);c.appendChild(element('h3','status-info-title',title));
    nodes.forEach(function(n){if(n)c.appendChild(n);});place.appendChild(c);return c;
   }
   function wrap(cls,nodes){var w=element('div',cls);nodes.forEach(function(n){if(n)w.appendChild(n);});return w;}
   function row(name){var b=display.querySelector('.status-toggle[data-setting-label="'+name+'"]');return b&&b.closest('.compact-state-row');}
   function existing(name){return display.querySelector('.status-info-card[aria-label="'+name+'"]');}
   // 聚會
   var line=element('p','side-summary');line.id='sideSummary';line.setAttribute('aria-live','polite');
   sideCard(columns.today[0],'目前聚會',[line,nextStep,start]);
   sideCard(columns.today[1],'排場',[modeField,avoidBox.node,actions,byId('matchHistoryBtn')]);
   sideCard(columns.today[0],'重新開始',[element('p','side-note','所有人回到休息區，場次歸零，對戰組合重新計算。'),byId('resetTodayBtn')],'side-danger');
   // 名單
   update.hidden=false;update.textContent='編輯今日名單';
   var pasteNote=byId('adminDataBody').querySelector('.help')||element('p','','貼上名單會清空目前場上與預備區，球員回到休息區。');pasteNote.classList.add('side-note');
   sideCard(columns.roster[0],'名單來源',[byId('importV10Btn'),update,wrap('side-pair',[byId('exportBackupBtn'),byId('importBackupBtn')]),pasteNote]);
   var colorLabel=byId('sharedColorLabel'),colorBox=wrap('side-colors',[colorLabel,byId('newPlayerColorGrid')]);colorLabel.classList.remove('status-info-title');
   var addCard=sideCard(columns.roster[1],'新增球員',[byId('newPlayerInput').parentNode,colorBox]);
   byId('zeroPlayerBtn').textContent='場次歸零';
   var pickHint=element('p','side-note','還沒選球員。請按「返回排場」點一位球員，再回到這裡修改。');
   var pickTools=wrap('side-selected-tools',[byId('renamePlayerInput').parentNode,byId('plusGameBtn').parentNode,byId('deletePlayerBtn')]);
   var pickCard=sideCard(columns.roster[1],'已選球員',[pickHint,pickTools]);
   sideCard(columns.roster[0],'全部場次',[element('p','side-note','所有人的場次改成 0，人留在原位。'),byId('resetAllGamesBtn')],'side-danger');
   // 語音、場地
   pages.voice.appendChild(voice);
   buildVoiceSynth(pages.voice);
   sideCard(columns.courts[0],'場地與預備區',[courtModes,nextCounts]);
   sideCard(columns.courts[1],'場地名稱',[byId('courtLabelControls'),byId('saveCourtLabelsBtn')]);
   columns.courts[0].appendChild(existing('手機遙控'));
   // 外觀
   var lookCard=existing('系統配色');lookCard.classList.add('side-look');pages.look.appendChild(lookCard);
   var nameFields=existing('球員姓名').querySelector('.player-text-grid');nameFields.classList.add('look-choices');
   byId('playerNameScaleSelect').setAttribute('aria-label','球員姓名大小');byId('playerNameFontSelect').setAttribute('aria-label','字體');
   var nameGroup=wrap('look-group side-name-group',[element('div','look-group-title','球員姓名'),nameFields]);lookBox.appendChild(nameGroup);
   sideCard(pages.look,'上場效果',[wrap('side-effect',[row('視覺提醒'),existing('上場提示').querySelector('.effect-grid')]),wrap('side-effect',[row('上場動畫'),moduleFields])]);
   // 系統
   sideCard(columns.system[0],'操作與提示',[row('按住拖動貼紙'),row('手動移動動畫'),row('輔助文字'),row('直屏管理員模式')]);
   sideCard(columns.system[1],'版本與紀錄',[byId('checkUpdateBtn'),byId('exportLogBtn')]);
   sideCard(columns.system[1],'清空全部',[element('p','side-note','刪除所有球員與紀錄，場地、外觀等設定也會變回預設。'),byId('clearAllBtn')],'side-danger');
   [tabs,home,detail].forEach(function(n){n.hidden=true;});
   var nameNode=byId('selectedAdminName');
   function refreshSelected(){
    var on=nameNode.classList.contains('show');byId('selectedAdminBar').classList.toggle('has-selected',on);
    pickHint.hidden=on;pickTools.hidden=!on;
    if(on&&colorBox.parentNode!==pickTools){pickTools.insertBefore(colorBox,pickTools.children[1]);columns.roster[1].insertBefore(pickCard,addCard);}
    if(!on&&colorBox.parentNode!==addCard){addCard.appendChild(colorBox);columns.roster[1].appendChild(pickCard);}
   }
   new MutationObserver(refreshSelected).observe(nameNode,{attributes:true,attributeFilter:['class']});refreshSelected();
   refreshSide=function(state,count,courtCount,nextCount,source,pending){
    textIfChanged(line,(count?count+' 人':'尚無名單')+'・'+courtCount+' 面場・預備 '+nextCount+' 組・音源'+(/Missing/.test(source)?'不足':/Ready/.test(source)?' Ready':'檢查中'));nextStep.hidden=!pending;
   };
   sideRoute=function(key){
    route=key;Object.keys(pages).forEach(function(k){pages[k].hidden=k!==key;buttons[k].setAttribute('aria-pressed',String(k===key));if(k===key)buttons[k].setAttribute('aria-current','page');else buttons[k].removeAttribute('aria-current');});
    document.querySelector('#floatPanel .panel-body').scrollTop=0;refreshSession();
   };
  }
 }
 if(location.search.indexOf('admin-compare=1')>=0){
  var compareCss=document.createElement('link');compareCss.rel='stylesheet';compareCss.href='./admin-compare.css?v=20261012';document.head.appendChild(compareCss);
  var compareJs=document.createElement('script');compareJs.src='./admin-compare.js?v=20261012';document.body.appendChild(compareJs);
 }
})();

'use strict';
const $=id=>document.getElementById(id);let cameraMode='third',lookYaw=0,lookPitch=0,fieldYaw=0,fieldPitch=0,joystick={x:0,y:0},lookGesture=null,suppressCanvasClick=0;let sceneFocused=false;let signup=false,state=null,polling=false,moveBusy=false,keys=new Set(),touch=new Set(),lastChat=0,authBusy=false;
async function api(path,data){const r=await fetch('/api/'+path,data===undefined?{}:{...((path==='sync'||path==='input')&&typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(5500)}:{}),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const obj=await r.json();if(!r.ok){let e=new Error(obj.error||'서버 연결 실패');e.status=r.status;throw e;}return obj;}
function mode(s){signup=s;$('authTitle').textContent=s?'새 모험가 등록':'모험가 로그인';$('confirmLabel').hidden=!s;$('confirm').required=s;$('password').autocomplete=s?'new-password':'current-password';$('authSubmit').textContent=s?'회원가입 및 입장 →':'대륙 입장 →';$('loginTab').classList.toggle('selected',!s);$('signupTab').classList.toggle('selected',s);$('authError').textContent='';}
const googleErrors={unavailable:'Google 로그인은 아직 서버 설정이 필요합니다.',rate:'잠시 후 다시 시도해 주세요.',expired:'로그인 요청이 만료되었어요. 다시 시도해 주세요.',cancelled:'Google 로그인이 취소되었어요.',failed:'Google 로그인에 실패했어요. 다시 시도해 주세요.'};
const googleError=new URLSearchParams(location.search).get('google_error');
if(googleError){$('authError').textContent=googleErrors[googleError]||googleErrors.failed;history.replaceState(null,'','/');}
$('googleLogin').onclick=()=>{location.assign('/auth/google');};
api('auth-config').then(cfg=>{$('googleLogin').disabled=!cfg.google;$('googleStatus').textContent=cfg.google?'Google 계정으로 안전하게 입장하세요.':'Google 로그인은 관리자 설정 후 이용할 수 있습니다.';}).catch(()=>{$('googleStatus').textContent='Google 로그인 설정을 확인할 수 없습니다.';});
$('loginTab').onclick=()=>mode(false);$('signupTab').onclick=()=>mode(true);
$('authForm').onsubmit=async e=>{e.preventDefault();if(authBusy)return;if(signup&&$('password').value!==$('confirm').value){$('authError').textContent='비밀번호가 일치하지 않습니다.';return;}authBusy=true;$('authSubmit').disabled=true;try{enter(await api(signup?'signup':'login',{name:$('name').value.trim(),password:$('password').value}));$('password').value='';$('confirm').value='';}catch(e){$('authError').textContent=e.message;}finally{authBusy=false;$('authSubmit').disabled=false;}};
function setSceneFocus(on){
 sceneFocused=!!on;document.querySelector('.world').classList.toggle('scene-focus',sceneFocused);document.body.classList.toggle('scene-focus',sceneFocused);$('sceneFocus').setAttribute('aria-pressed',String(sceneFocused));$('sceneFocus').textContent=sceneFocused?'메뉴 [F]':'모험 [F]';keys.clear();touch.clear();stopJoystick();lastResizeCheck=0;if(sceneFocused){$('map').focus({preventScroll:true});}else{window.scrollTo(0,0);}
}
$('sceneFocus').onclick=()=>setSceneFocus(!sceneFocused);
for(const b of document.querySelectorAll('[data-scene-open]'))b.onclick=()=>{if(state&&!state.arena?.match)$(b.dataset.sceneOpen).click();};
window.addEventListener('keydown',e=>{if($('quickPrefs').open||$('guideDialog').open||$('tutorialDialog').open)return;if(e.key==='Escape'&&state&&sceneFocused){e.preventDefault();setSceneFocus(false);}else if(e.key.toLowerCase()==='f'&&state&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!e.repeat)setSceneFocus(!sceneFocused);});
function enter(s){sessionEpoch++;fxCursor=0;latency=0;resetTutorial();$('statPanel').hidden=true;statSignature='';statDraft={};$('appearancePanel').hidden=true;if($('guideDialog').open)$('guideDialog').close();skillSignature='';$('skillPanel').hidden=true;$('skillFeedback').textContent='';resetUpdates();jobSignature='';atlasSignature='';$('leaderboardPanel').hidden=true;rankData=null;rankSession++;for(const id of ['rankRows','rankOwn','rankAdmins','rankStatus'])$(id).replaceChildren();npcSig='';npcSelected='';$('npcPanel').hidden=true;socialSignature=arenaSignature='';dmTarget='';dmSignature='';$('dmPanel').hidden=true;lastArenaId='';arenaWasActive=false;$('friendPanel').hidden=true;$('arenaPanel').hidden=true;FX?.reset();lastFullArenaSync=performance.now();nextAttackAt=0;state=s;fallbackEntities.clear();$('gearPanel').hidden=true;gearCatalog=null;gearCatalogKey='';$('jobPanel').hidden=true;$('atlasPanel').hidden=true;$('auth').hidden=true;$('game').hidden=false;$('logout').hidden=false;lastChat=0;$('messages').replaceChildren();for(const id of ['shopFeedback','travelFeedback','jobFeedback','gearFeedback'])$(id).textContent='';render();setSceneFocus(true);$('map').focus({preventScroll:true});}
function leave(){sessionEpoch++;if($('quickPrefs').open)$('quickPrefs').close();resetTutorial();setSceneFocus(false);$('statPanel').hidden=true;statSignature='';statDraft={};$('appearancePanel').hidden=true;if($('guideDialog').open)$('guideDialog').close();rankSession++;rankData=null;$('leaderboardPanel').hidden=true;FX?.reset();state=null;keys.clear();touch.clear();stopJoystick();$('auth').hidden=false;$('game').hidden=true;$('logout').hidden=true;$('online').textContent='WORLD ONLINE';}
$('logout').onclick=async()=>{try{await api('logout',{});leave();}catch(e){$('notice').textContent=e.message;}};
const FX=window.CrazyFX;let soundOn=true,musicOn=true;
function unlockAudio(){FX?.unlock();if(soundOn&&FX?.status()==='running')$('soundStatus').textContent=musicOn?'효과음 + 배경음 활성화':'효과음 활성화';}
document.addEventListener('pointerdown',e=>{unlockAudio();if(e.target.closest?.('button:not(:disabled)'))FX?.ui();},{capture:true});
document.addEventListener('keydown',unlockAudio,{capture:true});
$('soundBtn').onclick=()=>{soundOn=!soundOn;FX?.toggle(soundOn);$('soundBtn').textContent=soundOn?'🔊 소리 켜짐':'🔇 소리 꺼짐';$('soundBtn').setAttribute('aria-pressed',String(soundOn));$('soundStatus').textContent=soundOn?'소리 활성화':'모든 소리 음소거';};
$('musicBtn').onclick=()=>{musicOn=!musicOn;FX?.setMusic(musicOn);$('musicBtn').textContent=musicOn?'🎵 배경음 켜짐':'🎵 배경음 꺼짐';$('musicBtn').setAttribute('aria-pressed',String(musicOn));};
$('volume').oninput=()=>FX?.setVolume(Number($('volume').value)/100);
const pending=new Set();
async function action(action,extra={},feedback=null){if(!state)return;const group=feedback||action;if(pending.has(group))return;const epoch=sessionEpoch;pending.add(group);if(feedback)$(feedback).textContent='처리 중…';try{const result=await api('action',{action,...extra,aim:lookYaw,arena_frame:!!state.arena?.match,field_frame:!state.arena?.match&&['attack','magic','skill_use'].includes(action)});if(!state||epoch!==sessionEpoch)return;if(result.state){applySnapshot(result.state);}else FX?.ingest(result.effects,state.me,state.world);if(result.msg){$('notice').textContent=result.msg;if(feedback)$(feedback).textContent=result.msg;}return result;}catch(e){if(epoch!==sessionEpoch)return;if(e.status===401)leave();else{$('notice').textContent=e.message;if(feedback)$(feedback).textContent=e.message;}}finally{pending.delete(group);}}
function movement(){
 if(document.hidden||$('quickPrefs').open||$('guideDialog').open||$('tutorialDialog').open)return {x:0,y:0};
 const has=(...k)=>k.some(v=>keys.has(v)||touch.has(v)),x=Number(has('d','arrowright','right'))-Number(has('a','arrowleft','left'))+joystick.x,y=Number(has('s','arrowdown','down'))-Number(has('w','arrowup','up'))+joystick.y,l=Math.max(1,Math.hypot(x,y));
 if(!world3d||$('world3d').hidden){if(Math.hypot(x,y)>.1)lookYaw=Math.atan2(x,-y);return {x:x/l,y:y/l};}
 const c=Math.cos(lookYaw),s=Math.sin(lookYaw);return {x:(x*c-y*s)/l,y:(x*s+y*c)/l};
}
function cameraOptions(){return {mode:cameraMode,yaw:lookYaw,pitch:lookPitch,lite:prefs.effects==='lite',hd:prefs.mode==='high'};}
function updateCameraUI(){const supported=!!world3d&&!$('world3d').hidden;$('viewMode').disabled=!supported;$('viewMode').textContent=supported?(cameraMode==='first'?'1인칭 [V]':'3인칭 [V]'):'2D 호환';$('viewMode').setAttribute('aria-pressed',String(cameraMode==='first'&&supported));$('crosshair').hidden=!supported||cameraMode!=='first';document.querySelector('.look-hint').hidden=!supported;}
function toggleCamera(){if(!world3d||$('world3d').hidden)return;cameraMode=cameraMode==='first'?'third':'first';try{localStorage.setItem('crazy-camera-mode',cameraMode);}catch{}updateCameraUI();}
function stopJoystick(){joyId=null;joystick={x:0,y:0};$('joystickKnob').style.transform='translate(-50%,-50%)';}
let latency=0;
let lastFullArenaSync=0,nextAttackAt=0,lastMiniMapAt=0,lastHudAt=0;
function applySnapshot(next){
 if(next.server_time&&state?.server_time&&next.server_time<state.server_time)return;
 if(next.server_time)next.netDelay=latency;for(const e of next.effects||[])fxCursor=Math.max(fxCursor,e.id);
 if(next.arena_frame&&state?.arena?.match?.id===next.arena.match?.id){state={...state,server_time:next.server_time??state.server_time,arena:next.arena,skills:{...state.skills,...next.skills},me:{...state.me,...next.me}};renderSocial();renderSkills();$('notice').textContent=state.me.msg;}
 else if(next.field_frame&&state&&!state.arena?.match){state={...state,...next,me:{...state.me,...next.me},skills:{...state.skills,...next.skills}};FX?.ingest(state.effects,state.me,state.world);if(performance.now()-lastHudAt>=150){lastHudAt=performance.now();renderFieldFrame();}if(performance.now()-lastMiniMapAt>=350){lastMiniMapAt=performance.now();renderAtlas();}}
 else if(!next.arena_frame&&!next.field_frame){lastFullArenaSync=performance.now();state=next;render();}
}

const inputStream=Date.now().toString(36)+Math.random().toString(36).slice(2);let inputSeq=0,earlyInputs=0;
let sessionEpoch=0,fxCursor=0,syncTimer=0,sentAt=-1000,lastInput={x:0,y:0},lastRTT=0;
function scheduleSync(ms){clearTimeout(syncTimer);syncTimer=setTimeout(syncLoop,ms);}
function changed(m){return Math.hypot(m.x-lastInput.x,m.y-lastInput.y)>.06||!!(m.x||m.y)!==!!(lastInput.x||lastInput.y);}
function wakeSync(){
 if(!state)return;
 const m=movement();if(!changed(m))return;
 if(polling){
  if(earlyInputs>=2||performance.now()-sentAt<36)return;
  lastInput=m;sentAt=performance.now();earlyInputs++;
  api('input',{...m,stream:inputStream,seq:++inputSeq}).catch(()=>{}).finally(()=>earlyInputs--);
  return;
 }
 if(performance.now()-sentAt>=32)syncLoop();else scheduleSync(Math.max(0,32-performance.now()+sentAt));
}
async function syncLoop(){
 if(polling)return;
 if(!state){scheduleSync(240);return;}
 polling=true;const epoch=sessionEpoch,prev=state,m=movement(),start=performance.now();lastInput=m;sentAt=start;
 let delay=750;
 try{
  const compact=start-lastFullArenaSync<2200;
  const next=await api('sync',{...m,stream:inputStream,seq:++inputSeq,after_fx:fxCursor,arena_frame:compact&&!!prev.arena?.match,field_frame:compact&&!prev.arena?.match});
  if(state&&epoch===sessionEpoch){
   lastRTT=Math.round(performance.now()-start);latency=latency?Math.round(latency*.75+lastRTT*.25):lastRTT;
   applySnapshot(next);
   const interval=state.arena?.match?65:(m.x||m.y)?72:165;
   delay=document.hidden?800:Math.max(6,(changed(movement())?32:interval)-(performance.now()-start));
  }else delay=20;
 }catch(e){if(epoch===sessionEpoch){if(e.status===401)leave();else $('notice').textContent='연결 재시도 중…';}}
 finally{polling=false;scheduleSync(delay);}
}
syncLoop();
document.addEventListener('visibilitychange',()=>{keys.clear();touch.clear();stopJoystick();lookGesture=null;if(!polling)scheduleSync(0);});
window.addEventListener('blur',()=>queueMicrotask(wakeSync));
function requestAttack(){if(!state||$('quickPrefs').open||$('tutorialDialog').open||pending.has('attack')||state.arena?.match?.countdown||performance.now()<nextAttackAt)return;const j=state.me.job,cd=['fatebreaker','concept'].includes(j)?270:['swordsman','swordmaster','assassin','nightblade','shadowlord','abyssmonarch'].includes(j)?320:450;nextAttackAt=performance.now()+cd+8;if(!state.arena?.match)FX?.previewAttack(state.players.find(p=>p.name===state.me.name)||state.me,lookYaw);action('attack');}
setInterval(()=>{if(keys.has(' ')||touch.has('attack'))requestAttack();},55);
window.addEventListener('keydown',e=>{if($('quickPrefs').open||$('guideDialog').open||$('tutorialDialog').open||!state||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)||(document.activeElement.tagName==='BUTTON'&&e.key===' '))return;let k=e.key.toLowerCase();if(!['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' ','q','e','1','2','3','v'].includes(k))return;e.preventDefault();keys.add(k);if(!e.repeat){if(k==='v')toggleCamera();if(k==='q')action('magic');if(['1','2','3'].includes(k))castSkill(Number(k));if(k==='e')action('heal');if(k===' ')requestAttack();}});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{keys.clear();touch.clear();stopJoystick();});
function hold(b,k){b.onpointerdown=e=>{e.preventDefault();touch.add(k);b.setPointerCapture(e.pointerId);if(k==='attack'&&!b.disabled)requestAttack();};for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>touch.delete(k));}
document.querySelectorAll('[data-move]').forEach(b=>hold(b,b.dataset.move));hold($('attack'),'attack');hold($('mobileAttack'),'attack');$('mobileMagic').onclick=()=>action('magic');$('mobileHeal').onclick=()=>action('heal');$('viewMode').onclick=()=>{toggleCamera();$('map').focus({preventScroll:true});};$('magic').onclick=()=>{action('magic');$('map').focus();};$('heal').onclick=()=>{action('heal');$('map').focus();};document.querySelectorAll('[data-shop]').forEach(b=>b.onclick=()=>{action(b.dataset.shop,{},'shopFeedback');});
// In-game handbook: searchable static guidance plus authoritative live status.
const guide=$('guideDialog');let guideCategory='all',guideSignature='';
const guideEntries=[...document.querySelectorAll('.guide-entry')],guideNav=[...document.querySelectorAll('[data-guide-category]')];
function filterGuide(){
 const words=$('guideSearch').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);let count=0;
 for(const entry of guideEntries){const visible=(guideCategory==='all'||entry.dataset.category===guideCategory||(guideCategory==='help'&&entry.querySelector('.guide-tip')))&&words.every(w=>entry.textContent.toLocaleLowerCase().includes(w));entry.hidden=!visible;if(visible){count++;if(words.length||guideCategory!=='all')entry.open=true;}}
 $('guideCount').textContent=count+'개 항목';$('guideEmpty').hidden=count>0;
}
function renderGuideLive(){
 const live=$('guideLive');live.hidden=!state;if(!state)return;
 const m=state.me,match=!!state.arena?.match,story=state.story;
 const signature=JSON.stringify([m.realm,m.town,m.zone,m.job,m.level,m.admin,match,Math.ceil(m.return_cd),story?.stage,story?.completed]);
 if(signature===guideSignature)return;guideSignature=signature;
 $('guideCurrent').textContent='여명의 대륙 · '+m.zone+' · '+m.job_name+' · Lv.'+(m.admin?'∞':m.level);
 const checks=[
  [true,'모든 지역에서 무료 전직 가능'],
  [!match,match?'결투 중 — 전직·이동·장비 변경 불가':'결투 중 아님'],
  [m.job!=='novice',m.job==='novice'?'초보 모험가 — 기본 직업 전직 가능':'현재 직업: '+m.job_name],
 ];
 const ul=$('guideChecks');ul.replaceChildren(...checks.map(([ok,msg])=>{const li=document.createElement('li');li.textContent=(ok?'✓ ':'⚠ ')+msg;li.className=ok?'guide-ok':'guide-warn';return li;}));
 $('guideAtlas').disabled=match;$('guideReturn').disabled=match||m.return_cd>0;$('guideJobs').disabled=match;
 $('guideReturn').textContent=m.return_cd>0?'🏠 귀환 '+Math.ceil(m.return_cd)+'초':'🏠 마을 귀환';
}
function openGuide(){if(sceneFocused)setSceneFocus(false);
 keys.clear();touch.clear();stopJoystick();guideSignature='';guideCategory='all';$('guideSearch').value='';
 guideNav.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.guideCategory==='all')));
 guideEntries.forEach((e,i)=>e.open=i===0);filterGuide();renderGuideLive();
 if(!guide.open)guide.showModal();$('guideSearch').focus();
}
$('openGuide').onclick=openGuide;$('openGameGuide').onclick=openGuide;$('closeGuide').onclick=()=>guide.close();
guide.addEventListener('close',()=>{keys.clear();touch.clear();stopJoystick();});
$('guideSearch').oninput=filterGuide;
guideNav.forEach(b=>b.onclick=()=>{guideCategory=b.dataset.guideCategory;guideNav.forEach(n=>n.setAttribute('aria-pressed',String(n===b)));filterGuide();});
$('guideAtlas').onclick=()=>{guide.close();$('openAtlas').click();};
$('guideReturn').onclick=()=>{guide.close();$('townReturn').click();};
$('guideJobs').onclick=()=>{guide.close();$('openJobs').click();};
let skillSignature='';
const skillButtons=[...document.querySelectorAll('#skillBar [data-skill]')],mobileSkills=[...document.querySelectorAll('[data-mobile-skill]')];
mobileSkills.forEach(b=>b.onclick=()=>castSkill(Number(b.dataset.mobileSkill)));
function castSkill(slot){const b=skillButtons[slot-1];if(state?.skills&&b&&!b.disabled)action('skill_use',{slot});}
skillButtons.forEach(b=>b.onclick=()=>{castSkill(Number(b.dataset.skill));$('map').focus();});
$('openSkills').onclick=()=>{skillSignature='';openPanel('skillPanel');renderSkills();};
$('closeSkills').onclick=()=>{$('skillPanel').hidden=true;$('map').focus();};
function renderSkills(){
 const sk=state?.skills;if(!sk)return;
 const match=state.arena?.match;
 $('openSkills').disabled=!!match;
 $('magic').disabled=!!sk.suppressed||!!match?.countdown;$('mobileMagic').disabled=$('magic').disabled;$('mobileAttack').disabled=!!match?.countdown;$('mobileHeal').disabled=$('heal').disabled;
 $('skillSilence').textContent=sk.suppressed>0?'⚠ 권능 봉인 '+sk.suppressed.toFixed(1)+'초':'';
 skillButtons.forEach((b,i)=>{const v=sk.slots[i];const blocked=sk.suppressed>0&&v?.id!=='authority_null';b.disabled=!v||v.cd>0||blocked||!!match?.countdown;b.textContent=(i+1)+' · '+(v?v.name+(v.cd>0?' ('+v.cd.toFixed(1)+'초)':''):'빈 슬롯');b.classList.toggle('ranker-skill',v?.id==='authority_null');const m=mobileSkills[i];m.disabled=b.disabled;m.textContent=v?.cd>0?v.cd.toFixed(1):String(i+1);m.title=v?.name||'빈 슬롯';m.setAttribute('aria-label',v?.name||'빈 스킬 '+(i+1));});
 if($('skillPanel').hidden)return;
 const sig=JSON.stringify([sk.catalog,sk.slots.map(v=>v?.id),state.me.gold,state.arena.wins]);
 if(sig===skillSignature)return;skillSignature=sig;
 const equip=$('skillEquipped');equip.replaceChildren();
 sk.slots.forEach((v,i)=>{const b=document.createElement('button');b.textContent=(i+1)+' · '+(v?v.name+' (해제)':'비어 있음');b.disabled=!v;b.onclick=()=>action('skill_equip',{slot:i+1,id:null},'skillFeedback');equip.append(b);});
 const list=$('skillCards');list.replaceChildren();
 for(const s of sk.catalog){
  const card=document.createElement('article');card.className='skill-card'+(s.wins?' ranker-card':'');
  const title=document.createElement('h4');title.textContent=s.name;
  const rank=document.createElement('small');rank.textContent=s.rank+' · '+s.job;
  const desc=document.createElement('p');desc.textContent=s.description+' · 재사용 '+s.cooldown+'초';
  const req=document.createElement('p');req.textContent=s.wins?'PvP '+s.wins+'승 필요 · 현재 '+state.arena.wins+'승':'Lv.'+s.level+' · '+s.cost.toLocaleString()+' G';
  const actions=document.createElement('div');actions.className='skill-bar';
  if(!s.learned){const b=document.createElement('button');b.textContent=s.available?'습득하기':'🔒 해금 조건 미충족';b.disabled=!s.available||state.me.gold<s.cost;b.onclick=()=>action('skill_learn',{id:s.id},'skillFeedback');actions.append(b);}
  else for(let i=1;i<=3;i++){const b=document.createElement('button');b.textContent=sk.slots[i-1]?.id===s.id?i+'번 장착됨':i+'번 장착';b.disabled=!s.available||sk.slots[i-1]?.id===s.id;b.onclick=()=>action('skill_equip',{id:s.id,slot:i},'skillFeedback');actions.append(b);}
  card.append(rank,title,desc,req,actions);list.append(card);
 }
}
function openPanel(id){if(sceneFocused)setSceneFocus(false);keys.clear();touch.clear();stopJoystick();const panel=$(id);panel.hidden=false;panel.scrollIntoView({behavior:'smooth',block:'center'});panel.focus({preventScroll:true});}
$('openShop').onclick=()=>openPanel('shopPanel');
let gearCatalog=null,gearCatalogKey='',gearLoading=false,gearSignature='';
const equipKey=()=>state?state.me.name+'|'+state.me.job+'|'+state.me.admin:'';
function openGear(){openPanel('gearPanel');renderGear();}
$('openGear').onclick=openGear;$('openGearShop').onclick=openGear;$('closeGear').onclick=()=>{$('gearPanel').hidden=true;$('map').focus();};
function options(node,items,selected){node.replaceChildren(...items.map(i=>{const o=document.createElement('option');o.value=i.id;o.textContent=i.name;return o;}));if(items.some(i=>String(i.id)===String(selected)))node.value=selected;}
async function loadGear(){const key=equipKey();if(!key||gearLoading)return;gearLoading=true;try{const result=await api('gear-catalog');if(equipKey()===key){gearCatalog=result;gearCatalogKey=key;gearSignature='';renderGear();}}catch(e){$('gearFeedback').textContent=e.message;}finally{gearLoading=false;}}
function gearInfo(id){if(!gearCatalog||!id)return null;const [slot,family,rank]=id.split(':'),r=gearCatalog.ranks.find(r=>r.rank===Number(rank)),f=gearCatalog.families[family];if(!r||!f||(family==='admin')!==(r.rank===66))return null;return {id,slot,family,rank:r.rank,sort_rank:r.sort_rank??r.rank,grade:r.grade,name:f[slot],color:r.color,bonus:Math.floor((slot==='weapon'?r.atk:r.defense)*f.multiplier/100),price:state.me.free_shop?0:Math.floor(r.price*f.multiplier/100)};}
function gearText(info,showPrice=false){if(!info)return '장비를 선택하세요.';return '['+info.grade+'] '+info.name+' · '+(info.slot==='weapon'?'공격력':'방어력')+' +'+info.bonus.toLocaleString()+(showPrice?' · '+info.price.toLocaleString()+' G':'');}
function selectedGear(){return gearInfo($('gearSlot').value+':'+$('gearFamily').value+':'+$('gearRank').value);}
function updateRankOptions(){if(!gearCatalog)return;const family=$('gearFamily').value,rank=$('gearRank').value;options($('gearRank'),gearCatalog.ranks.filter(r=>family==='admin'?r.rank===66:r.rank!==66).map(r=>({id:r.rank,name:r.grade})),rank);}
function updateGearPreview(){if(!state||!gearCatalog)return;const m=state.me,info=selectedGear(),own=info&&m.inventory.includes(info.id),isEquipped=info&&m.equipped[info.slot]===info.id;
$('gearPreview').textContent=gearText(info,true)+(own?' · 보유 중':'');$('gearPreview').style.color=info?.color||'';$('buyGear').textContent=own?'보유 중':'구매 '+(info?info.price.toLocaleString():'–')+' G';$('buyGear').disabled=!info||own;$('equipBought').disabled=!own||isEquipped;$('equipBought').textContent=isEquipped?'장착 중':'장착';
const selected=gearInfo($('inventoryItem').value);$('inventoryPreview').textContent=gearText(selected);$('inventoryPreview').style.color=selected?.color||'';const allowed=selected&&(m.equip_families.includes(selected.family));$('equipInventory').disabled=!allowed||m.equipped[selected?.slot]===selected?.id;$('equipInventory').textContent=!selected?'선택 장비 장착':!allowed?'직업 제한':m.equipped[selected.slot]===selected.id?'장착 중':'선택 장비 장착';}
function renderGear(){if(!state||$('gearPanel').hidden)return;const m=state.me;
$('gearPrivilege').textContent=m.admin?'★ 관리자 전용 장비 · 어드민급 지급 완료':m.free_shop?'🎁 원격 상점 전 상품 0 G · 일반 유저':('보유 골드: '+m.gold.toLocaleString()+' G');
const key=equipKey();if(!gearCatalog||gearCatalogKey!==key){if(!gearLoading)loadGear();return;}
const sign=key+'|'+m.inventory.join(',')+'|'+JSON.stringify(m.equipped)+'|'+m.weapon+'|'+m.armor+'|'+m.gold;if(sign===gearSignature)return;gearSignature=sign;
const cards=$('equippedCards');cards.replaceChildren(...['weapon','armor'].map(slot=>{const g=state.gear?.[slot],el=document.createElement('div');el.className='equipped-card';const title=document.createElement('strong');title.textContent=(slot==='weapon'?'🗡 공격 무기':'🛡 방어구')+' +'+m[slot];const detail=document.createElement('span');detail.textContent=gearText(g);detail.style.color=g?.color||'';el.append(title,detail);return el;}));
const family=$('gearFamily').value;options($('gearFamily'),Object.entries(gearCatalog.families).filter(([k])=>m.equip_families.includes(k)).map(([k,v])=>({id:k,name:v.label})),family);updateRankOptions();updateInventory();updateGearPreview();}
function updateInventory(){if(!state||!gearCatalog)return;const slot=$('inventorySlot').value,chosen=$('inventoryItem').value;const items=state.me.inventory.map(gearInfo).filter(i=>i&&i.slot===slot).sort((a,b)=>b.sort_rank-a.sort_rank||b.bonus-a.bonus);options($('inventoryItem'),items.map(i=>({id:i.id,name:'['+i.grade+'] '+i.name+' (+'+i.bonus+')'+(state.me.equipped[slot]===i.id?' ✓':'')})),chosen);$('inventoryCount').textContent=state.me.inventory.length+'개';updateGearPreview();}
$('gearFamily').onchange=()=>{updateRankOptions();updateGearPreview();};$('gearSlot').onchange=()=>{updateRankOptions();updateGearPreview();};$('gearRank').onchange=updateGearPreview;$('inventorySlot').onchange=updateInventory;$('inventoryItem').onchange=updateGearPreview;
$('buyGear').onclick=()=>{const g=selectedGear();if(g)action('gear_buy',{item:g.id},'gearFeedback');};$('equipBought').onclick=()=>{const g=selectedGear();if(g)action('gear_equip',{item:g.id},'gearFeedback');};$('equipInventory').onclick=()=>{if($('inventoryItem').value)action('gear_equip',{item:$('inventoryItem').value},'gearFeedback');};
$('openJobs').onclick=()=>{openPanel('jobPanel');renderJobs();};$('closeJobs').onclick=()=>{$('jobPanel').hidden=true;$('map').focus();};
let jobSignature='';
function renderJobs(){
 if(!state?.jobs||$('jobPanel').hidden)return;
 const {jobs,second_jobs,me}=state;const sig=JSON.stringify([jobs,second_jobs,me.job,me.town,me.realm,!!state.arena?.match]);
 $('jobIntro').textContent='어디서나 무료 전직 · 직업별 해금 조건은 유지됩니다.';
 if(sig===jobSignature)return;jobSignature=sig;
 const groups=[['basicJobs',jobs.filter(j=>!j.hidden),false],['hiddenJobs',jobs.filter(j=>j.hidden),false],['secondBasicJobs',second_jobs.filter(j=>!j.hidden),true],['secondHiddenJobs',second_jobs.filter(j=>j.hidden),true]];
 for(const [id,list,second] of groups){
  const wrap=$(id);wrap.replaceChildren();
  for(const j of list){
   const card=document.createElement('div');card.className='job-card'+(second?' second-job-card':'')+(me.job===j.id?' active':'');
   const h=document.createElement('strong');h.textContent=!second&&j.hidden&&!j.unlocked&&!j.divine?'🔒 ???':(j.divine&&!j.unlocked?'🔒 ':'')+j.name;
   const desc=document.createElement('p');desc.textContent=second?j.description:j.hidden&&!j.unlocked?'해금 단서: '+j.clue:j.description;
   const b=document.createElement('button');b.type='button';b.disabled=!j.unlocked||me.job===j.id||!!state.arena?.match;
   b.textContent=me.job===j.id?'현재 직업':j.unlocked?second?'2차 전직':'전직':'잠김';b.onclick=()=>action('job',{job:j.id},'jobFeedback');
   card.append(h,desc);
   if(second){const req=document.createElement('p');req.className='job-requirement';req.textContent=j.divine?j.parent+' · '+j.clue:j.parent+' · Lv.'+j.level+' · '+j.chapter+'장 완료';card.append(req);}
   card.append(b);wrap.append(card);
  }
 }
}

$('openAtlas').onclick=()=>{$('atlasPanel').hidden=false;openPanel('atlasPanel');renderAtlas();};$('closeAtlas').onclick=()=>{$('atlasPanel').hidden=true;$('map').focus();};
$('storyTravel').onclick=()=>{if(state?.story.target_region)travel(state.story.target_region);};function travel(id){keys.clear();touch.clear();stopJoystick();action('travel',{region:id},'travelFeedback').then(result=>{if(result){$('atlasPanel').hidden=true;$('map').focus();}});}
$('townReturn').onclick=()=>{keys.clear();touch.clear();stopJoystick();action('return_town');$('map').focus();};
$('chatForm').onsubmit=e=>{e.preventDefault();let body=$('chatInput').value.trim();if(body){action('chat',{body});$('chatInput').value='';}$('map').focus();};
let socialSignature='',arenaSignature='',lastArenaId='',arenaWasActive=false,dmTarget='',dmSignature='',dmBusy=false;
function socialList(id,items,empty,make){const container=$(id);container.replaceChildren();if(!items.length){const el=document.createElement('div');el.className='social-empty';el.textContent=empty;container.append(el);return;}for(const item of items){const row=document.createElement('div');row.className='social-row';const {label,buttons}=make(item);const name=document.createElement('strong');name.textContent=label;row.append(name);for(const [label,fn,disabled] of buttons){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=!!disabled;b.onclick=fn;row.append(b);}container.append(row);}}
function friendAct(act,target){return action(act,{target},'friendFeedback');}
function duelAct(act,target){return action(act,{target},'arenaFeedback');}
function openFriends(){openPanel('friendPanel');renderSocial();}
function openArena(){openPanel('arenaPanel');renderSocial();}
$('openFriends').onclick=openFriends;$('openArena').onclick=openArena;
$('closeFriends').onclick=()=>{$('friendPanel').hidden=true;$('map').focus();};
$('closeArena').onclick=()=>{$('arenaPanel').hidden=true;$('map').focus();};
$('friendForm').onsubmit=async e=>{e.preventDefault();if(await friendAct('friend_request',$('friendName').value.trim()))$('friendName').value='';};
$('arenaLeave').onclick=()=>{if(confirm('대전을 기권하고 원래 위치로 돌아갈까요?'))action('arena_leave',{},'arenaFeedback');};
function openDM(name){dmTarget=name;dmSignature='';$('dmPanel').hidden=false;$('dmTitle').textContent='✉ '+name+' 님과의 개인 메시지';$('dmHistory').replaceChildren();$('dmFeedback').textContent='';$('dmInput').value='';$('dmInput').focus();refreshDM();}
$('dmClose').onclick=()=>{dmTarget='';$('dmPanel').hidden=true;};
async function refreshDM(){if(!state||!dmTarget||dmBusy||$('friendPanel').hidden||$('dmPanel').hidden)return;const target=dmTarget,owner=state.me.name;dmBusy=true;try{const r=await api('friend-messages?target='+encodeURIComponent(target));if(!state||state.me.name!==owner||dmTarget!==target)return;const sig=JSON.stringify(r.messages.map(m=>m.id));if(sig===dmSignature)return;dmSignature=sig;const h=$('dmHistory');h.replaceChildren();for(const m of r.messages){const row=document.createElement('div');row.className='dm-message'+(m.sender===owner?' own':'');const who=document.createElement('small');who.textContent=m.sender;const body=document.createElement('span');body.textContent=m.body;row.append(who,body);h.append(row);}if(!r.messages.length)h.textContent='아직 대화가 없습니다. 친구에게 인사해 보세요!';h.scrollTop=h.scrollHeight;}catch(e){if(dmTarget===target)$('dmFeedback').textContent=e.message;}finally{dmBusy=false;}}
$('dmForm').onsubmit=async e=>{e.preventDefault();const target=dmTarget,body=$('dmInput').value.trim();if(!target||!body)return;if(await action('friend_message',{target,body},'dmFeedback')){if(dmTarget===target)$('dmInput').value='';refreshDM();}};
setInterval(refreshDM,1600);
function renderDuelTier(a){
 const t=a.tier;if(!t)return;
 $('duelTierName').replaceChildren(tierBadge(t),document.createTextNode(' · 누적 '+rankNum(a.wins)+'승'));
 $('duelTierProgress').style.width=(t.next_wins===null?100:100*(a.wins-t.min_wins)/(t.next_wins-t.min_wins))+'%';
 $('duelTierNext').textContent=t.next_wins===null?'최고 티어 달성!':t.next_name+'까지 '+(t.next_wins-a.wins)+'승 남음';
 $('duelTierPath').replaceChildren(...a.tiers.map(x=>{const el=tierBadge(x);el.textContent=x.name+' '+x.wins+'승';el.classList.toggle('current-tier',x.id===t.id);return el;}));
}
function tierBadge(t){const el=document.createElement('span');el.className='tier-badge tier-'+t.id;el.textContent=t.name;return el;}
function renderSocial(){
 const {friends:f,arena:a,online_players:online,me}=state;if(!f||!a)return;
 $('openFriends').textContent='👥 친구'+(f.incoming.length?' ('+f.incoming.length+')':'');
 $('openArena').textContent='⚔ PvP 아레나'+(a.incoming.length?' ('+a.incoming.length+')':'');
 if(dmTarget&&!f.friends.some(x=>x.name===dmTarget)){dmTarget='';$('dmPanel').hidden=true;}
 const fs=$('friendPanel').hidden?'':JSON.stringify([f,!!a.match]);
 if(fs!==socialSignature&&!$('friendPanel').hidden){socialSignature=fs;socialList('friendList',f.friends,'아직 친구가 없습니다.',x=>({label:(x.online?'🟢 ':'⚪ ')+x.name+(x.busy?' · 대전 중':''),buttons:[['메시지',()=>openDM(x.name)],['PvP 도전',()=>{openArena();duelAct('duel_request',x.name);},!x.online||x.busy||!!a.match],['삭제',()=>friendAct('friend_remove',x.name)]]}));socialList('friendIncoming',f.incoming,'받은 요청 없음',x=>({label:x,buttons:[['수락',()=>friendAct('friend_accept',x)],['거절',()=>friendAct('friend_decline',x)]]}));socialList('friendOutgoing',f.outgoing,'보낸 요청 없음',x=>({label:x,buttons:[['취소',()=>friendAct('friend_cancel',x)]]}));}
 const as=$('arenaPanel').hidden?'':JSON.stringify([a.incoming,a.outgoing,online,a.wins,a.losses,a.draws,a.last,!!a.match,me.name]);
 if(as!==arenaSignature&&!$('arenaPanel').hidden){arenaSignature=as;renderDuelTier(a);$('arenaRecord').textContent='🏆 '+a.wins+'승  ·  '+a.losses+'패  ·  '+a.draws+'무';$('arenaResult').textContent=a.last?'최근 결과: '+a.last:'';$('arenaLobby').hidden=!!a.match;const busy=!!a.match||a.incoming.length>0||a.outgoing.length>0;socialList('arenaCandidates',online,'다른 플레이어가 접속하면 도전할 수 있어요.',x=>({label:x.name+' · Lv.'+(x.admin?'∞':x.level)+(x.busy?' · 대전 중':x.admin?' · 관리자':''),buttons:[['도전',()=>duelAct('duel_request',x.name),busy||x.busy]]}));socialList('arenaIncoming',a.incoming,'받은 도전 없음',x=>({label:x,buttons:[['수락',()=>duelAct('duel_accept',x)],['거절',()=>duelAct('duel_decline',x)]]}));socialList('arenaOutgoing',a.outgoing,'보낸 도전 없음',x=>({label:x,buttons:[['취소',()=>duelAct('duel_cancel',x)]]}));}
 const match=a.match;const hp=match?.fighters.find(f=>f.name===me.name)||me;$('scenePlayer').textContent=me.name+' · Lv. '+(me.admin?'∞':me.level);$('mobileHP').textContent=me.admin?'HP ∞':'HP '+rankNum(hp.hp)+' / '+rankNum(hp.maxhp);$('mobileHpBar').style.width=Math.max(0,Math.min(100,100*hp.hp/hp.maxhp))+'%';const worldBox=$('map').parentElement;worldBox.classList.toggle('in-arena',!!match);FX?.setBattle(match);$('arenaMusic').textContent=match?'🎵 '+(match.music==='divine-judgment'?'신의 심판 · Divine Judgment':match.music==='end-of-existence'?'존재의 종말 · End of Existence':'결투 음악'):'';$('arenaHud').hidden=!match;$('heal').disabled=!!match&&(!match.healing_allowed||match.countdown>0||match.heal_cd>0||me.potions<=0);$('heal').textContent=match?.healing_allowed?(match.heal_cd>0?'회복 '+match.heal_cd.toFixed(1)+'초':'🧪 회복 [E] · '+me.potions):'🧪 회복 [E]';
 for(const id of ['townReturn','openShop','openGear','openAppearance','openStats','openAtlas','openJobs'])if(match)$(id).disabled=true;else if(id!=='townReturn')$(id).disabled=false;
 if(match){$('arenaTimer').textContent=match.countdown>0?'시작 '+Math.ceil(match.countdown)+'초':match.divine?'시간 제한 없음':Math.ceil(match.remaining)+'초';$('arenaMatchStatus').textContent='1 VS 1 · '+match.fighters.map(x=>x.name+' '+(x.admin?'HP ∞':x.hp.toLocaleString()+'/'+x.maxhp.toLocaleString())).join('  |  ')+(match.divine?(match.warning?' · ⚠ 광역기 범위 밖으로 이동!':match.exposed?' · 약점 노출 '+match.exposed.toFixed(1)+'초':' · 회복 물약 허용 · 깨라고 만든 게 아니다.'):'');$('zone').textContent=match.divine?'✦ 운명의 경계':match.npc?'⚔ NPC 결투 아레나':'⚔ PvP 아레나';const af=match.fighters.find(x=>x.name===me.name);if(af){$('combatPower').textContent='⚔ 전투력 '+(me.admin?'∞':Number(me.combat_power).toLocaleString('ko-KR'));$('hpbar').style.width=100*af.hp/af.maxhp+'%';$('profile').textContent=af.name+' · '+(af.admin?'ADMIN Lv.∞ / HP ∞ / 공격력 ∞':'Lv.'+af.level+' / HP '+af.hp+'/'+af.maxhp+' / 공격력 '+af.atk+' / 스킬 기반 공격력 '+(af.skill_atk??af.atk)+' / 방어력 '+af.defense)+' · '+af.weapon_rank+' / '+af.armor_rank+(match.healing_allowed?' · 물약 '+me.potions+'개':' · 물약 금지');}$('realmTitle').textContent=match.divine?'초월의 전당':'결투의 전당';$('realmEyebrow').textContent=match.npc?'NPC ARENA / LIVE':'PVP ARENA / LIVE';$('magic').textContent=match.fighters.find(x=>x.name===me.name)?.skill_cd>0?'⚡ '+match.fighters.find(x=>x.name===me.name).skill_cd.toFixed(1)+'초':'⚡ '+me.skill_name+' [Q]';
 if(match.id!==lastArenaId){fieldYaw=lookYaw;fieldPitch=lookPitch;const self=match.fighters.find(f=>f.name===me.name),enemy=match.fighters.find(f=>f.name!==me.name);if(self&&enemy)lookYaw=Math.atan2(enemy.x-self.x,self.y-enemy.y);lookPitch=0;lastArenaId=match.id;lastFullArenaSync=performance.now();keys.clear();touch.clear();stopJoystick();for(const id of ['friendPanel','arenaPanel','gearPanel','appearancePanel','statPanel','atlasPanel','jobPanel','npcPanel','skillPanel'])$(id).hidden=true;$('map').focus();}}
 else if(arenaWasActive){lookYaw=fieldYaw;lookPitch=fieldPitch;arenaWasActive=false;arenaSignature='';keys.clear();touch.clear();stopJoystick();openArena();}
 arenaWasActive=!!match;
}
let arenaPoses=new Map(),arenaAnimId='',arenaEventSeq=-1,arenaParticles=[],arenaPositions=new Map(),arenaTime=0,arenaSnapshot=null,arenaBackdrop=new Map(),arenaSlow=0,arenaFast=0,arenaLow=false;
const arenaProject=(x,y,h=0)=>window.CrazyWorld3D.arenaProject(x,y,h);
function arenaBackground(divine){
 if(arenaBackdrop.has(divine))return arenaBackdrop.get(divine);
 const b=document.createElement('canvas');b.width=W;b.height=H;const c=b.getContext('2d'),p=arenaProject;
 const gold=divine?'#cf9dff':'#d3aa65',stone=divine?'#51456f':'#777886',shade=divine?'#322648':'#3d4355',bright=divine?'#8d7fb1':'#aaa7a0';
 const poly=(pts,fill,stroke)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}};
 const face=(x1,y1,x2,y2,h,col)=>poly([p(x1,y1,h),p(x2,y1,h),p(x2,y2,h),p(x1,y2,h)],col);
 const box=(x1,y1,x2,y2,h,col,base=0)=>{poly([p(x1,y2,base),p(x2,y2,base),p(x2,y2,h),p(x1,y2,h)],shade);poly([p(x2,y1,base),p(x2,y2,base),p(x2,y2,h),p(x2,y1,h)],stone);face(x1,y1,x2,y2,h,col);};
 const bg=c.createLinearGradient(0,0,0,H);bg.addColorStop(0,divine?'#17132b':'#18263d');bg.addColorStop(.6,divine?'#49315a':'#536073');bg.addColorStop(1,'#171c2a');c.fillStyle=bg;c.fillRect(0,0,W,H);
 for(let i=0;i<64;i++){c.fillStyle=i%7===0?'#f9e7b5':'#ffffff35';c.fillRect((i*137+11)%W,(i*47+13)%165,i%7===0?2:1,1);}
 // Monumental back arcade, with shaded columns and heraldic banners.
 for(let i=0;i<8;i++){const x=-24+i*126,y=-90;const [sx,sy]=p(x,y,170);const [ex]=p(x+126,y,170),r=(ex-sx)/2;c.strokeStyle=stone;c.lineWidth=17;c.beginPath();c.arc(sx+r,sy,r*.86,Math.PI,Math.PI*2);c.stroke();c.strokeStyle=gold;c.lineWidth=2;c.stroke();if(i%2===0){let mid=(sx+ex)/2;poly([[mid-13,sy-3],[mid+13,sy-3],[mid+13,sy+42],[mid,sy+55],[mid-13,sy+42]],divine?'#6f3ea7':'#852e48',gold);c.fillStyle=gold;c.fillRect(mid-1,sy+8,3,20);c.fillRect(mid-7,sy+14,15,3);}}
 for(let i=0;i<=8;i++){const x=-24+i*126;box(x-17,-108,x+17,-72,178,bright,30);box(x-22,-113,x+22,-67,187,gold,178);box(x-22,-113,x+22,-67,39,bright,25);}
 for(let i=3;i>=0;i--){let y=25-i*30,h=16+i*14;box(-60-i*9,y-30,1020+i*9,y,h,bright);for(let side of [-1,1]){let x=480+side*(476+i*30);box(x-14,25,x+14,520,h,bright);}}
 box(-15,24,975,580,0,stone,-22);face(45,55,915,545,1,divine?'#30283f':'#424b5c');
 for(let x=45;x<915;x+=54)for(let y=55;y<545;y+=49)face(x+1,y+1,Math.min(x+53,915),Math.min(y+48,545),2,((Math.round((x-45)/54+(y-55)/49))&1)?(divine?'#3c314e':'#485264'):(divine?'#372d48':'#3d4657'));
 const ring=(r,w,col)=>{c.beginPath();for(let i=0;i<=64;i++){let a=i*Math.PI/32,at=p(480+Math.cos(a)*r,300+Math.sin(a)*r,3);i?c.lineTo(...at):c.moveTo(...at);}c.strokeStyle=col;c.lineWidth=w;c.stroke();};
 for(const r of [80,126,162])ring(r,2,gold);poly([p(45,55,3),p(915,55,3),p(915,545,3),p(45,545,3)],'#00000000',gold);
 for(let side of [-1,1])for(let y of [65,210,390]){const x=480+side*498;box(x-19,y-18,x+19,y+18,12,bright);box(x-10,y-10,x+10,y+10,86,stone,12);box(x-16,y-15,x+16,y+15,94,gold,86);const [sx,sy]=p(x,y,105);const glow=c.createRadialGradient(sx,sy,1,sx,sy,30);glow.addColorStop(0,'#fff2b5');glow.addColorStop(.22,divine?'#c38aff':'#eca950');glow.addColorStop(1,'#ffffff00');c.fillStyle=glow;c.fillRect(sx-30,sy-30,60,60);}
 arenaBackdrop.set(divine,b);return b;
}
function drawArena(t){const a=state.arena.match,me=state.me,c=ctx;
 if(arenaAnimId!==a.id){arenaAnimId=a.id;arenaEventSeq=-1;arenaParticles=[];arenaPositions.clear();arenaPoses.clear();arenaTime=t;arenaSnapshot=null;arenaSlow=arenaFast=0;arenaLow=false;}
 const dt=Math.min(.05,Math.max(0,(t-arenaTime)/1000));arenaTime=t;
 const next=a!==arenaSnapshot;arenaSnapshot=a;
 const input=movement(),factor=1-Math.exp(-dt*15);
 for(const f of a.fighters){let p=arenaPositions.get(f.name);if(!p){p={x:f.x,y:f.y,moving:false};arenaPositions.set(f.name,p);}
 const own=f.name===me.name,dx=f.x-p.x,dy=f.y-p.y,oldX=p.x,oldY=p.y;
 if(own&&!a.countdown&&(input.x||input.y)){const d=Math.max(1,Math.hypot(input.x,input.y));if(next){p.x+=dx*.45;p.y+=dy*.45;}p.x=Math.max(65,Math.min(895,p.x+input.x/d*210*dt));p.y=Math.max(80,Math.min(520,p.y+input.y/d*210*dt));if(Math.hypot(dx,dy)>65){p.x=f.x;p.y=f.y;}p.moving=true;}
 else{p.x+=dx*factor;p.y+=dy*factor;p.moving=Math.hypot(dx,dy)>2;}
 const step=Math.hypot(p.x-oldX,p.y-oldY);p.phase=((p.phase||0)+step/168)%1;p.moving=step>.15;
 }
 for(const e of a.events){if(e.id<=arenaEventSeq)continue;arenaEventSeq=Math.max(arenaEventSeq,e.id);arenaParticles.push({...e,start:t});if(e.kind==='attack'||e.kind==='skill')arenaPoses.set(e.actor,{start:t,angle:Math.atan2(e.tx-e.x,e.ty-e.y)});FX?.arenaSound(e);}
 arenaParticles=arenaParticles.filter(e=>t-e.start<650).slice(-16);
 const low=isLow(true);
 const pulse=arenaParticles.reduce((m,e)=>e.actor===me.name&&e.kind==='skill'?Math.max(m,Math.sin(Math.PI*Math.min(1,(t-e.start)/650))):m,0);const gl=world3d?.drawArena(a,me,arenaPositions,t,low,{...cameraOptions(),pulse},arenaPoses);$('world3d').hidden=!gl;if(!gl)resizeGameCanvas();const at=gl?(x,y,h=0)=>world3d.projectArena(x,y,h):arenaProject;
 c.clearRect(0,0,W,H);if(!gl)c.drawImage(arenaBackground(a.divine),0,0);
 c.save();
 const ring=(x,y,r,h,col,width,alpha=1,fill=false)=>{if(!at(x,y,h)&&!gl)return;c.globalAlpha=alpha;c.beginPath();const segments=low?20:36;let started=false;for(let i=0;i<=segments;i++){const ang=2*Math.PI*i/segments,p=at(x+Math.cos(ang)*r,y+Math.sin(ang)*r,h);if(!p){started=false;continue;}if(started)c.lineTo(...p);else{c.moveTo(...p);started=true;}}if(fill){c.fillStyle=col;c.fill();}else{c.lineWidth=width;c.strokeStyle=col;c.stroke();}c.globalAlpha=1;};
 const tag=(txt,x,y,h,col,size)=>{const p=at(x,y,h);if(p)label(txt,...p,col,size);};
 const streak=(p,q,col,width,alpha)=>{if(!p||!q)return;c.globalAlpha=alpha;c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.moveTo(...p);c.lineTo(...q);c.stroke();c.globalAlpha=1;};
 if(a.warning){const w=a.warning;ring(w.x,w.y,w.radius,4,'#ff254f',1,.30,true);ring(w.x,w.y,w.radius,4,'#ff788d',4);tag('⚠ 광역기! 피하세요!',w.x,w.y,20,'#fff0ae',21);}
 for(const e of arenaParticles){const age=Math.max(0,(t-e.start)/650),fade=1-age,col=e.kind==='blast'?'#ff507a':e.kind==='heal'?'#76f5b5':e.ranker?'#d78bff':'#ffcf7c',r=e.radius*(.55+.45*age),kind=window.CrazyWorld3D.weaponKind({gear_family:e.weapon_family,job:e.job});
 if(e.kind==='blast'||e.kind==='heal'||(e.kind==='skill'&&(e.ranker||kind==='staff')))ring(e.x,e.y,r,6,col,4,fade);
 if(e.kind==='skill'||e.kind==='blast')FX?.skillEffect(c,at,e,age,fade,low);if(e.kind==='attack'||e.kind==='skill'){FX?.weaponEffect(c,at,e,Math.min(1,age*1.7),fade,low);if(e.amount>0)FX?.impactEffect(c,at,{...e,sx:e.x,sy:e.y,x:e.tx,y:e.ty},age,fade,low);}
 c.globalAlpha=fade;if(e.label)tag(e.label,e.x,e.y,80+age*30,'#eecbff',17);if(e.amount)tag((e.hits>1?e.hits+' HIT · ':'')+'-'+e.amount,e.tx,e.ty,65+age*55,'#ff8b8b',20);if(e.heal)tag('+'+e.heal,e.x,e.y,65+age*55,'#76f5b5',20);c.globalAlpha=1;}
 for(const f of [...a.fighters].sort((a,b)=>arenaPositions.get(a.name).y-arenaPositions.get(b.name).y)){const own=f.name===me.name,p=arenaPositions.get(f.name),ground=at(p.x,p.y,2),boss=a.divine&&f.npc,k=boss?1.5:1;if(gl&&own&&cameraMode==='first')continue;
 if(!gl&&ground){const strike=arenaPoses.get(f.name),pose=window.CrazyWorld3D.poseFrame(strike,t),sprite=window.CrazyWorld3D.sprite(f,strike?.angle||-.18,pose,!pose&&p.moving?1+Math.floor((p.phase||0)*6):0),bob=p.moving?Math.sin(t/85)*1.5:0,sw=58*k,sh=sw*sprite.height/sprite.width;c.drawImage(sprite,ground[0]-sw/2,ground[1]-sh*.91+bob,sw,sh);}
 const head=at(p.x,p.y,boss?105:75);if(head){const [lx,ly]=head;rect(lx-38,ly-1,76,7,'#131a28');rect(lx-38,ly-1,76*Math.max(0,Math.min(1,f.hp/f.maxhp)),7,own?'#65edc7':'#ff7185');label(f.name+' · '+(f.admin?'∞':f.hp.toLocaleString()),lx,ly-7,own?'#c2fff1':'#ffe6c0',14);if(boss&&a.exposed)label('약점 노출!',lx,ly-27,'#ffe08b',17);}
 }
 if(a.countdown>0)label(String(Math.ceil(a.countdown)),W/2,H/2,'#ffdd87',70);
 c.restore();

}

let npcSig='',npcSelected='';
// A persistent, optional conversation chain. Existing accounts are not teleported automatically.
let tutorialPaused=false,tutorialShown=-1,tutorialRendered=-1;
function fieldNPCs(){return [...(state?.npcs||[]),...(state?.tutorial?.npcs||[])];}
function resetTutorial(){tutorialPaused=false;tutorialShown=tutorialRendered=-1;if($('tutorialDialog').open)$('tutorialDialog').close();$('tutorialQuest').hidden=true;}
function tutorialNear(){const t=state?.tutorial;return t?.target&&Math.hypot(state.me.x-t.target.x,state.me.y-t.target.y)<=105;}
function showTutorial(){
 const t=state?.tutorial;if(!t||t.done||state.arena?.match)return;
 if(t.step>=2&&!tutorialNear()){tutorialPaused=false;$('notice').textContent=t.target.name+'에게 가까이 가서 대화하세요.';return;}
 tutorialPaused=false;tutorialShown=t.step;keys.clear();touch.clear();stopJoystick();if($('guideDialog').open)$('guideDialog').close();
 $('tutorialProgress').textContent='시작의 대륙 · 튜토리얼 '+(t.step+1)+' / 4';$('tutorialName').textContent=t.target.name;
 if(tutorialRendered!==t.step){tutorialRendered=t.step;$('tutorialText').textContent=t.dialog;$('tutorialFeedback').textContent='';$('tutorialChoices').replaceChildren(...t.choices.map((choice,index)=>{const b=document.createElement('button');b.type='button';b.textContent=choice;b.onclick=async()=>{if(pending.has('tutorialFeedback'))return;const old=t.step;const r=await action('tutorial_answer',{step:old,choice:index},'tutorialFeedback');if(r&&state?.tutorial?.step!==old){$('tutorialFeedback').textContent='';refreshTutorial();}};return b;}));}
 $('tutorialTravel').hidden=state.me.x<3550&&state.me.x>2850&&state.me.y>1700&&state.me.y<2300;
 if(!$('tutorialDialog').open)$('tutorialDialog').showModal();
}
function refreshTutorial(){if($('quickPrefs').open)return;
 const t=state?.tutorial;if(!t||t.done||state.arena?.match){$('tutorialQuest').hidden=true;if($('tutorialDialog').open)$('tutorialDialog').close();return;}
 const d=Math.round(Math.hypot(state.me.x-t.target.x,state.me.y-t.target.y)/20);$('tutorialQuest').hidden=false;$('tutorialQuest').textContent='◆ 첫걸음 '+(t.step+1)+'/4 · '+t.target.name+(t.step>=2?' · '+d+'m':' · 대화');
 if($('tutorialDialog').open&&tutorialRendered!==t.step){if(t.step>=2&&!tutorialNear()){$('tutorialDialog').close();}else showTutorial();}
 else if(!tutorialPaused&&tutorialShown!==t.step&&(t.step<2||tutorialNear()))showTutorial();
}
$('tutorialQuest').onclick=()=>{const t=state?.tutorial;if(!t||t.done)return;tutorialPaused=false;if(t.step<2||tutorialNear())showTutorial();else if(state.me.x>3550||state.me.x<2850||state.me.y<1700||state.me.y>2300){if(confirm('시작의 대륙으로 이동해서 튜토리얼을 이어갈까요?'))action('tutorial_travel');}else $('notice').textContent=t.target.name+'에게 다가가세요. NPC 이름을 누르면 대화할 수 있어요.';};
$('tutorialLater').onclick=()=>{tutorialPaused=true;$('tutorialDialog').close();};
$('tutorialDialog').addEventListener('cancel',()=>{tutorialPaused=true;});
$('tutorialSkip').onclick=async()=>{if(confirm('이 계정의 튜토리얼을 종료할까요?'))await action('tutorial_skip',{},'tutorialFeedback');};
$('tutorialTravel').onclick=async()=>{await action('tutorial_travel',{},'tutorialFeedback');$('tutorialTravel').hidden=true;};
function openNPC(id=''){if(state?.tutorial&&!state.tutorial.done&&id===state.tutorial.target.id){showTutorial();return;}if(typeof id==='string'&&id.startsWith('tutorial:')){$('notice').textContent='먼저 현재 튜토리얼 안내를 완료하세요.';return;}if(typeof id==='string')npcSelected=id;openPanel('npcPanel');npcSig='';renderNPC();}
$('openNPC').onclick=()=>openNPC();$('closeNPC').onclick=()=>{$('npcPanel').hidden=true;$('map').focus();};
function renderNPC(){if(!state?.npcs)return;const npcs=state.npcs,match=state.arena?.match;const active=npcs.filter(n=>n.progress!==null);$('openNPC').textContent='✦ NPC / 의뢰'+(active.length?' ('+active.length+')':'');$('openNPC').disabled=!!match;if($('npcPanel').hidden)return;
 const sig=JSON.stringify([npcs.map(n=>[n.id,n.unlocked,n.near,n.progress,n.cooldown,n.duel_wins]),!!match,npcSelected]);if(sig===npcSig)return;npcSig=sig;
 const track=$('npcQuestTracker');track.replaceChildren(...active.map(n=>{const d=document.createElement('div');d.className='npc-track';d.textContent=(n.progress>=n.goal?'✓ 보상 수령 가능: ':'진행 중: ')+n.title+' · '+n.target_name+' '+n.progress+'/'+n.goal;return d;}));
 const list=$('npcList');list.replaceChildren(...[...npcs].sort((a,b)=>(b.id===npcSelected)-(a.id===npcSelected)||b.near-a.near||b.unlocked-a.unlocked).map(n=>{const card=document.createElement('article');card.className='npc-card'+(n.divine?' divine-npc':'')+(n.near?' near':'')+(!n.unlocked?' locked':'');const h=document.createElement('h4');h.textContent=(n.unlocked?(n.near?'✦ ':'◇ '):'🔒 ')+n.name;const loc=document.createElement('p');loc.textContent=n.region_name+' · '+(n.near?'대화 가능':'좌표 '+Math.round(n.x)+' / '+Math.round(n.y))+(n.divine?' · 초월 NPC':' · 결투 Lv.'+n.level);
 const quest=document.createElement('p');quest.textContent=n.title+' · '+n.target_name+' '+(n.progress??0)+'/'+n.goal+(n.cooldown?' · 재의뢰 '+n.cooldown+'초':'');
 const reward=document.createElement('div');reward.className='npc-reward';reward.textContent='보상 '+n.gold.toLocaleString()+' G · '+n.xp.toLocaleString()+' XP · 장비 '+n.reward_grade;const duel=document.createElement('p');duel.textContent='NPC 결투 승리 '+n.duel_wins+'회 · 첫 승리 보상 지급';
 const actions=document.createElement('div');actions.className='npc-actions';const add=(txt,fn,disabled)=>{const b=document.createElement('button');b.type='button';b.textContent=txt;b.disabled=!!disabled;b.onclick=fn;actions.append(b);};
 if(n.divine){quest.textContent=n.title+' · 최대 체력 '+n.maxhp.toLocaleString()+' · 광역 공격 · 물약 허용';reward.textContent=n.lore||'깨라고 만든 게 아니다.';duel.textContent=n.duel_wins?'✦ 운명을 넘어선 기록 · 어디서나 '+n.unlock_job+' 전직 가능':!n.unlocked?'🔒 운명을 거스르는 자에게만 열린 경계. 필수 진행 대상 아님.':'필수 진행 대상 아님 · 쓰러뜨린 경우에만 '+n.unlock_job+' 영구 해금';if(!n.near)add('왕도 이동',()=>{keys.clear();touch.clear();stopJoystick();action('travel',{region:n.region},'npcFeedback');},!n.unlocked||match);add('⚠ 운명에 맞서기',()=>action('npc_duel',{npc:n.id},'npcFeedback'),!n.near||!n.unlocked||match);card.append(h,loc,quest,reward,duel,actions);return card;}
 if(!n.near)add('지역 이동',()=>{keys.clear();touch.clear();stopJoystick();action('travel',{region:n.region},'npcFeedback');},!n.unlocked||match);
 if(n.progress===null)add(n.cooldown?'대기 중':'의뢰 수락',()=>action('npc_accept',{npc:n.id},'npcFeedback'),!n.near||!n.unlocked||!!n.cooldown||match);
 else add(n.progress>=n.goal?'보상 받기':'사냥 진행 중',()=>action('npc_claim',{npc:n.id},'npcFeedback'),!n.near||n.progress<n.goal||!n.unlocked||match);
 add('⚔ NPC 결투',()=>action('npc_duel',{npc:n.id},'npcFeedback'),!n.near||!n.unlocked||match);card.append(h,loc,quest,reward,duel,actions);return card;}));
}

let rankData=null,rankMode='power',rankSession=0,rankBusy=false;
const rankNum=n=>Number(n).toLocaleString('ko-KR');
function rankCard(e,mode){
 const row=document.createElement('div');row.className='rank-row'+(e.name===state.me.name?' rank-self':'')+(e.rank<=3?' rank-medal rank-'+e.rank:'');
 const pos=document.createElement('strong');pos.className='rank-position';pos.textContent=e.rank===undefined?'★':(['🥇','🥈','🥉'][e.rank-1]||'#'+e.rank);
 const who=document.createElement('div');const name=document.createElement('strong');name.textContent=e.name+(e.name===state.me.name?' (나)':'')+(e.admin?' · ADMIN':'');
 const detail=document.createElement('small');detail.textContent=(e.online?'● 접속 중':'○ 오프라인')+' · Lv.'+(e.admin?'∞':e.level)+' · '+e.job;who.append(name,detail);if(mode==='duel'&&e.tier)who.append(tierBadge(e.tier));
 const value=document.createElement('div');value.className='rank-value';const score=document.createElement('strong');score.textContent=mode==='power'?(e.admin?'∞':rankNum(e.power)):(rankNum(e.wins)+'승');value.append(score);
 if(mode==='duel'){const sub=document.createElement('small');sub.textContent=rankNum(e.losses)+'패 '+rankNum(e.draws)+'무 · 승률 '+e.win_rate+'%';value.append(sub);}
 row.append(pos,who,value);return row;
}
function paintLeaderboard(){
 const duel=rankMode==='duel';
 $('rankPower').setAttribute('aria-pressed',String(!duel));$('rankDuel').setAttribute('aria-pressed',String(duel));
 $('rankDescription').textContent=duel?'누적 PvP 승수 순 · 승수가 같으면 공동 순위 · 승률은 참고용 · NPC 결투 제외':'최대 체력, 장착 장비, 강화, 직업 공격·방어·스킬 계수 및 배분 스탯을 합산 · 관리자 전투력은 별도 표시';
 if(!rankData||!state)return;
 const b=rankData[rankMode],own=b.me;const adminOwn=rankData.admins.find(e=>e.name===state.me.name);
 $('rankOwn').textContent='내 순위 · '+(own?'#'+own.rank+' / '+rankNum(b.total)+'명 · '+(duel?(own.tier?.name||'')+' · '+rankNum(own.wins)+'승 '+rankNum(own.losses)+'패 '+rankNum(own.draws)+'무':rankNum(own.power)+' 전투력'):!duel&&adminOwn?'ADMIN · 전투력 ∞ (별도)':'아직 결투 기록 없음 · '+(state.arena?.tier?.name||'브론즈'));
 $('rankAdmins').replaceChildren(...(!duel?rankData.admins.map(e=>rankCard(e,'power')):[]));
 $('rankRows').replaceChildren(...b.rows.map(e=>rankCard(e,rankMode)));
 if(!b.rows.length)$('rankRows').textContent=duel?'아직 완료된 PvP 결투가 없습니다. 첫 승리에 도전하세요!':'순위에 등록된 모험가가 없습니다.';
 $('rankStatus').textContent='전체 '+rankNum(b.total)+'명 · 상위 100명 · 10초마다 서버 순위 갱신';
}
async function refreshLeaderboard(){
 if(!state||$('leaderboardPanel').hidden||rankBusy)return;
 rankBusy=true;const session=rankSession;$('refreshLeaderboard').disabled=true;
 if(!rankData)$('rankStatus').textContent='순위를 불러오는 중…';
 try{const data=await api('leaderboard');if(session!==rankSession||!state)return;rankData=data;paintLeaderboard();}
 catch(e){if(session===rankSession)$('rankStatus').textContent='순위를 불러오지 못했습니다. '+e.message;}
 finally{rankBusy=false;$('refreshLeaderboard').disabled=false;}
}
$('openLeaderboard').onclick=()=>{openPanel('leaderboardPanel');paintLeaderboard();refreshLeaderboard();};
$('closeLeaderboard').onclick=()=>{$('leaderboardPanel').hidden=true;$('map').focus();};
$('rankPower').onclick=()=>{rankMode='power';paintLeaderboard();};
$('rankDuel').onclick=()=>{rankMode='duel';paintLeaderboard();};
$('refreshLeaderboard').onclick=refreshLeaderboard;
setInterval(()=>{if(!document.hidden)refreshLeaderboard();},10000);

let updatesSignature='',updatesLoading=false,updatesSession=0,displayedUpdateId='',updatesAccount='';
function resetUpdates(){updatesSession++;updatesSignature='';displayedUpdateId='';updatesAccount='';$('settingsPanel').hidden=true;$('updateAlert').hidden=true;$('announcementList').replaceChildren();$('announcementForm').reset();$('announcementFeedback').textContent='';}
function updateKind(kind){return kind==='preview'?'다음 업데이트 예고':'업데이트 로그';}
function renderUpdates(){
 const a=state?.announcements;if(!a)return;
 if(updatesAccount!==state.me.name){updatesAccount=state.me.name;updatesSignature='';displayedUpdateId='';}
 $('openSettings').textContent='⚙ 시스템 설정'+(a.enabled&&a.unread?' 🔔 '+a.unread:'');
 $('toggleUpdateAlerts').textContent=a.enabled?'🔔 알림 켜짐':'🔕 알림 꺼짐';$('toggleUpdateAlerts').setAttribute('aria-pressed',String(a.enabled));
 $('announcementEditor').hidden=!a.can_publish;$('markUpdatesRead').disabled=!a.unread;
 $('updateAlert').hidden=!a.enabled||!a.unread||!$('settingsPanel').hidden;
 $('updateAlertText').textContent=a.latest?updateKind(a.latest.kind)+' · '+a.latest.title:'';
 if(a.enabled&&a.latest&&a.latest.id!==displayedUpdateId){displayedUpdateId=a.latest.id;FX?.ui();}
 if(!$('settingsPanel').hidden){const sig=JSON.stringify([a.latest?.id,a.unread,a.can_publish]);if(sig!==updatesSignature)refreshUpdates();}
}
async function refreshUpdates(){
 if(!state||$('settingsPanel').hidden||updatesLoading)return;
 updatesLoading=true;const session=updatesSession;try{
 const result=await api('announcements');if(!state||session!==updatesSession||$('settingsPanel').hidden)return;
 const a=result.summary;updatesSignature=JSON.stringify([a.latest?.id,a.unread,a.can_publish]);
 $('announcementList').replaceChildren(...result.items.map(item=>{
  const card=document.createElement('article');card.className='announcement-card';const head=document.createElement('div');head.className='announcement-meta';head.textContent=updateKind(item.kind)+' · '+item.author+' · '+new Date(item.published_at*1000).toLocaleString('ko-KR');const h=document.createElement('h4');h.textContent=item.title;const body=document.createElement('p');body.textContent=item.body;card.append(head,h,body);return card;
 }));if(!result.items.length)$('announcementList').textContent='아직 업데이트 소식이 없습니다.';
 $('markUpdatesRead').dataset.item=result.items[0]?.id||'';
 }catch(e){if(session===updatesSession)$('announcementFeedback').textContent=e.message;}finally{updatesLoading=false;}
}
function openUpdates(){openPanel('settingsPanel');updatesSignature='';renderUpdates();}
$('openSettings').onclick=openUpdates;$('showUpdateAlert').onclick=openUpdates;
$('closeSettings').onclick=()=>{$('settingsPanel').hidden=true;renderUpdates();$('map').focus();};
$('toggleUpdateAlerts').onclick=()=>action('update_alerts',{enabled:!state.announcements.enabled},'announcementFeedback');
$('markUpdatesRead').onclick=()=>{const id=$('markUpdatesRead').dataset.item;if(id)action('announcements_read',{id},'announcementFeedback');};
$('announcementForm').onsubmit=async e=>{e.preventDefault();if(!state?.announcements?.can_publish)return;const v={kind:$('announcementKind').value,title:$('announcementTitle').value.trim(),body:$('announcementBody').value.trim()};if(!v.title||!v.body)return;if(!confirm('모든 유저에게 이 공지를 게시할까요?'))return;const result=await action('announcement_publish',v,'announcementFeedback');if(result){$('announcementForm').reset();updatesSignature='';refreshUpdates();}};
function renderFieldFrame(){if(!state)return;refreshTutorial();const {me,online,story,mobs,world}=state;FX?.ingest(state.effects,me,world);if(FX?.status()==='running'&&soundOn)$('soundStatus').textContent=musicOn?'효과음 + 배경음 활성화':'효과음 활성화';$('online').textContent='대륙 접속 · '+online+'명';$('realmEyebrow').textContent='OPEN WORLD / 3D MMO';$('realmTitle').textContent=world.name;$('stats').textContent=`${me.admin?"★ ADMIN · Lv.∞":"Lv."+me.level}  |  🪙 ${me.gold} G  |  처치 ${me.kills}`;$('profile').textContent=`${me.name} · ${me.admin?"관리자 · Lv.∞ / HP ∞ / 공격력 ∞":"Lv."+me.level+" / HP "+me.hp+"/"+me.maxhp+" / 공격력 "+me.effective_atk+" / 스킬 공격력 "+me.effective_skill_atk+" / 방어력 "+me.defense} / 물약 ${me.potions} · ${me.job_name}`;$('hpbar').style.width=100*me.hp/me.maxhp+'%';$('combatPower').textContent='⚔ 전투력 '+(me.admin?'∞':rankNum(me.combat_power))+' · '+(me.job_stage===2?'2차 전직':me.job_stage===1?'1차 전직':'전직 전')+' · '+(state.arena?.tier?.name||'브론즈');$('xpbar').style.width=(me.admin?100:100*me.xp/(me.level*45))+'%';$('townReturn').textContent=me.return_cd>0?'🏠 귀환 '+Math.ceil(me.return_cd)+'초':'🏠 마을 귀환';$('townReturn').disabled=me.return_cd>0;
if(story){$('storyTitle').textContent=story.title+' ('+Math.min(story.stage,story.total)+'/'+story.total+')';$('storyTravel').hidden=story.completed;$('storyNarrative').textContent=story.description;$('storyDetails').textContent=story.completed?'대륙 스토리 완료!':story.target+' 처치 '+story.count+' / '+story.goal+' · 보상 '+story.gold+' G';$('storyBar').style.width=(story.completed?100:100*story.count/story.goal)+'%';$('storyRoute').textContent=story.completed?'🏆 대륙의 수호자':'📍 '+story.zone+(me.admin?' · 관리자: 보스 즉시 도전 가능':'');}
$('bossWarning').textContent=mobs.some(m=>m.warning&&Math.hypot(m.x-me.x,m.y-me.y)<240)?'⚠ 최종 보스 광역 공격! 붉은 원 밖으로 피하세요!':'';

$('magic').textContent=me.magic>0?'⚡ '+me.magic.toFixed(1)+'초':'⚡ '+me.skill_name+' [Q]';$('notice').textContent=me.msg;$('zone').textContent=(me.town?'🛡 ':'⚔ ')+me.zone;$('coords').textContent=Math.round(me.x)+' / '+Math.round(me.y);$('scenePlayer').textContent=me.name+' · Lv. '+(me.admin?'∞':me.level);$('mobileHP').textContent=me.admin?'HP ∞':'HP '+rankNum(me.hp)+' / '+rankNum(me.maxhp);$('mobileHpBar').style.width=Math.max(0,Math.min(100,100*me.hp/me.maxhp))+'%';renderSkills();}
function render(){if(!state)return;renderStats();const {me,players,chat}=state;renderFieldFrame();$('atlasTitle').textContent='🗺 통합 대륙 지도 · 12,800 × 8,000';$('openJobs').hidden=false;renderJobs();const shop=state.shop;$('swordPrice').textContent=shop.sword.cost.toLocaleString('ko-KR')+' G';$('armorPrice').textContent=shop.armor.cost.toLocaleString('ko-KR')+' G';$('potionPrice').textContent=shop.potion.cost.toLocaleString('ko-KR')+' G';$('swordGain').textContent='+'+shop.sword.next_level+' 강화 · 기본 공격력 +'+shop.sword.gain.toLocaleString('ko-KR');$('armorGain').textContent='+'+shop.armor.next_level+' 강화 · 최대 체력 +'+shop.armor.gain.toLocaleString('ko-KR');
$('shopStatus').textContent=(me.free_shop?'모든 상품 0 G · ':'이용 가능 · ')+'보유 '+me.gold+' G';$('equipment').textContent=(state.gear?.weapon.grade||'')+' 무기 +'+me.weapon+' · '+(state.gear?.armor.grade||'')+' 방어구 +'+me.armor+' · 물약 '+me.potions;renderGear();
renderAtlas();$('players').replaceChildren(...players.map(p=>{let el=document.createElement('div');el.textContent='● '+p.name+(p.admin?' · ADMIN Lv.∞':' · Lv.'+p.level+' · '+p.job_name);return el;}));for(const m of chat){if(m.id<=lastChat)continue;const row=document.createElement('div'),n=document.createElement('strong');n.textContent=m.name+': ';row.append(n,document.createTextNode(m.body));$('messages').append(row);lastChat=m.id;$('messages').scrollTop=$('messages').scrollHeight;}while($('messages').children.length>60)$('messages').firstChild.remove();renderSocial();renderNPC();renderUpdates();renderSkills();if($('guideDialog').open)renderGuideLive();}
const inviteUrl='https://crazy-rpg-online-aexa.onrender.com/';
const inviteText='여명의 궤적 · 하늘 정원\n하나의 거대한 오픈월드, 40개 사냥터, 히든 직업, 장비 강화, 실시간 PvP! 설치 없이 친구들과 모험을 시작하자!';
async function shareInvite(feedback){
 const report=message=>{if(feedback)$(feedback).textContent=message;else $('notice').textContent=message;};
 if(navigator.share){try{await navigator.share({title:'여명의 궤적',text:inviteText,url:inviteUrl});report('게임 공유 완료!');return;}catch(e){if(e.name==='AbortError')return;}}
 const message=inviteText+'\n'+inviteUrl;
 try{await navigator.clipboard.writeText(message);report('홍보 문구와 게임 링크를 복사했습니다! 친구에게 붙여넣으세요.');}
 catch{window.prompt('아래 홍보 문구와 링크를 복사하세요.',message);}
}
$('sharePublic').onclick=()=>shareInvite('sharePublicFeedback');
$('shareGame').onclick=()=>shareInvite();
let atlasSignature='';
function renderAtlas(){if(!state?.world)return;const {world,me,story}=state;const regions=world.regions;
 const cv=$('minimap'),c=cv.getContext('2d'),mid=cv.width/2,rad=mid-3,scale=rad/360,px=x=>mid+(x-me.x)*scale,py=y=>mid+(y-me.y)*scale;
 c.clearRect(0,0,cv.width,cv.height);c.save();c.beginPath();c.arc(mid,mid,rad,0,Math.PI*2);c.clip();c.fillStyle='#243e48';c.fillRect(0,0,cv.width,cv.height);
 for(const r of regions){const [x1,x2,y1,y2]=r.bounds;if(x2<me.x-360||x1>me.x+360||y2<me.y-360||y1>me.y+360)continue;c.globalAlpha=.48;c.fillStyle=r.color;c.fillRect(px(x1),py(y1),(x2-x1)*scale,(y2-y1)*scale);c.globalAlpha=1;}
 c.strokeStyle='#e9e6c626';c.lineWidth=1;for(const r of [rad*.36,rad*.70]){c.beginPath();c.arc(mid,mid,r,0,Math.PI*2);c.stroke();}
 for(const mob of state.mobs||[]){const dx=mob.x-me.x,dy=mob.y-me.y;if(dx*dx+dy*dy>360*360)continue;c.fillStyle=mob.warning?'#ff976f':'#e4908d';c.beginPath();c.arc(px(mob.x),py(mob.y),3,0,Math.PI*2);c.fill();}
 for(const player of state.players||[]){if(player.name===me.name||Math.hypot(player.x-me.x,player.y-me.y)>360)continue;c.fillStyle='#91e6d4';c.beginPath();c.arc(px(player.x),py(player.y),3,0,Math.PI*2);c.fill();}
 const target=state.tutorial&&!state.tutorial.done?state.tutorial.target:regions.find(r=>r.id===story?.target_region);if(target){let dx=target.x-me.x,dy=target.y-me.y,dist=Math.hypot(dx,dy),k=Math.min(1,335/Math.max(1,dist));c.fillStyle='#ffdf88';c.beginPath();c.arc(px(me.x+dx*k),py(me.y+dy*k),4,0,Math.PI*2);c.fill();}
 c.translate(mid,mid);c.rotate(lookYaw);c.fillStyle='#f7f3d5';c.strokeStyle='#253c42';c.lineWidth=1.6;c.beginPath();c.moveTo(0,-8);c.lineTo(5,6);c.lineTo(0,3);c.lineTo(-5,6);c.closePath();c.fill();c.stroke();c.restore();c.strokeStyle='#e6d7a4';c.lineWidth=2;c.beginPath();c.arc(mid,mid,rad,0,Math.PI*2);c.stroke();c.fillStyle='#fff2c8';c.font='bold 10px system-ui';c.textAlign='center';c.fillText('N',mid,10);
 if(!$('atlasPanel').hidden){const cv=$('atlasMap'),c=cv.getContext('2d'),sx=cv.width/world.width,sy=cv.height/world.height;c.fillStyle='#263d37';c.fillRect(0,0,cv.width,cv.height);
 for(const r of regions){const [x1,x2,y1,y2]=r.bounds;c.fillStyle=r.color;c.fillRect(x1*sx,y1*sy,(x2-x1)*sx,(y2-y1)*sy);c.strokeStyle='#181e26';c.strokeRect(x1*sx,y1*sy,(x2-x1)*sx,(y2-y1)*sy);c.fillStyle=r.id===story.target_region?'#ffe36b':'#fff';c.beginPath();c.arc(r.x*sx,r.y*sy,3,0,Math.PI*2);c.fill();c.font='bold 8px system-ui';c.textAlign='center';c.fillText(r.name,(x1+x2)/2*sx,(y1+y2)/2*sy);}
 c.fillStyle='#67edff';c.strokeStyle='#0a1820';c.lineWidth=2;c.beginPath();c.arc(me.x*sx,me.y*sy,6,0,Math.PI*2);c.fill();c.stroke();}
 if(!$('atlasPanel').hidden){const sig=JSON.stringify([story.target_region,me.admin,regions.map(r=>me.combat_power>=r.recommended),!!state.arena?.match]);if(sig!==atlasSignature){atlasSignature=sig;$('regionList').replaceChildren(...regions.map(r=>{const b=document.createElement('button');b.type='button';b.disabled=!!state.arena?.match;const ready=me.admin||me.combat_power>=r.recommended;b.textContent=(r.town?'🏠 ':(regions.indexOf(r)-3)+'. '+(ready?'⚔ ':'⚠ '))+r.name+(r.town?' · 안전지대':' · 권장 '+rankNum(r.recommended))+(r.id===story.target_region?' · 퀘스트':'');b.title=r.town?'안전지대':r.monster+' · '+(ready?'권장 전투력 충족':'권장 전투력 미달 · 이동 가능');b.onclick=()=>travel(r.id);return b;}));}}
}
$('minimap').onclick=()=>$('openAtlas').click();
$('atlasMap').onclick=e=>{if(!state)return;const b=e.currentTarget.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*state.world.width,y=(e.clientY-b.top)/b.height*state.world.height;const r=state.world.regions.find(r=>x>=r.bounds[0]&&x<=r.bounds[1]&&y>=r.bounds[2]&&y<=r.bounds[3]);if(r)travel(r.id);};
const canvas=$('map'),ctx=canvas.getContext('2d');let W=960,H=600;
function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),w,h);}function label(s,x,y,color='#fff',size=12){ctx.font=`bold ${size}px system-ui`;ctx.textAlign='center';ctx.fillStyle='#142028';ctx.fillText(s,x+1,y+2);ctx.fillStyle=color;ctx.fillText(s,x,y);}function tree(x,y){rect(x-5,y-6,10,22,'#674f3e');rect(x-22,y-34,44,29,'#254f3b');rect(x-15,y-45,30,30,'#38704b');rect(x-11,y-41,9,14,'#58935f');}
const world3d=window.CrazyWorld3D?.create($('world3d'),canvas);
const statMeta={strength:['💪 힘'],intelligence:['✦ 지능'],concept:['∞ 개념'],health:['♥ 건강'],defense:['🛡 방어력']};
function statDescription(st,k){
 const g=st.gains;return ({strength:'기본 공격력 +'+fmtStat(g.strength)+' · 스킬 기반 공격력에도 반영',intelligence:'스킬 기반 공격력 +'+fmtStat(g.intelligence),concept:'공격력 +'+fmtStat(g.strength)+' · 지능 +'+fmtStat(g.intelligence)+' · 최대 HP +'+fmtStat(g.health)+' · 방어력 +'+fmtStat(g.defense),health:'최대 체력 +'+fmtStat(g.health),defense:'받는 피해 감소 · 방어력 +'+fmtStat(g.defense)})[k]+' / 1P';}
let statSignature='',statDraft={},statInputs={},statDraftJob='';
const fmtStat=v=>Number(v||0).toLocaleString('ko-KR');
function statSum(){return Object.values(statDraft).reduce((x,y)=>x+y,0);}
function setStatCount(key,value){
 const st=state?.stat_info;if(!st||st.admin||!st.allowed.includes(key))return;
 const n=Math.max(0,Math.floor(Number(value)||0)),max=Math.max(0,st.remaining-statSum()+(statDraft[key]||0));statDraft[key]=Math.min(n,max);if(statInputs[key])statInputs[key].value=statDraft[key];updateStatDraft();
}
function updateStatDraft(){const st=state?.stat_info;if(!st)return;const count=statSum();$('statDraft').textContent='선택 '+fmtStat(count)+' P · 배분 후 '+(st.admin?'∞':fmtStat(Math.max(0,st.remaining-count)))+' P';$('statApply').disabled=st.admin||count===0||count>st.remaining||!!state.arena?.match||pending.has('statFeedback');}
function renderStats(){
 const st=state?.stat_info;if(!st)return;const txt='📊 스탯 포인트 ('+(st.admin?'∞':fmtStat(st.remaining))+')';if($('openStats').textContent!==txt)$('openStats').textContent=txt;
 if($('statPanel').hidden)return;
 if(statDraftJob!==state.me.job){statDraftJob=state.me.job;statDraft={};statSignature='';}
 const sig=JSON.stringify([st.remaining,st.total,st.allocated,st.allowed,st.admin,state.me.job,st.normal,st.skill,st.defense,st.maxhp,st.level,st.gains]);
 if(sig!==statSignature){statSignature=sig;
 $('statRemaining').textContent=st.admin?'∞':fmtStat(st.remaining);$('statTotal').textContent=st.admin?'∞':fmtStat(st.total);$('statSpent').textContent=st.admin?'∞':fmtStat(st.total-st.remaining);
 $('statJobHint').textContent=st.admin?'관리자 무한 능력치 · 포인트 배분 불필요':st.transcendent?'초월 직업 · 개념 하나로 힘·지능·건강·방어력 동시 강화 · 현재 Lv.'+fmtStat(st.level)+' 배율':(st.allowed.includes('intelligence')?'힘과 지능 사용 가능':'지능은 지정 계열 전용')+' · 현재 Lv.'+fmtStat(st.level)+' 배율 · 성장 상한 없음';
 $('statCurrent').replaceChildren(...[['공격력',st.normal],['스킬 공격력',st.skill],['최대 HP',st.maxhp],['방어력',st.defense]].map(([k,v])=>{let el=document.createElement('span');el.textContent=k+' '+(st.admin?'∞':fmtStat(v));return el;}));
 let remaining=st.remaining||0;for(const k of Object.keys(statDraft)){if(!st.allowed.includes(k))delete statDraft[k];else{statDraft[k]=Math.min(statDraft[k],remaining);remaining-=statDraft[k];}}
 statInputs={};$('statRows').replaceChildren();
 for(const k of st.allowed){
   const row=document.createElement('div');row.className='stat-row';const info=document.createElement('div'),title=document.createElement('strong'),desc=document.createElement('small');
   title.textContent=statMeta[k][0]+' · '+fmtStat(st.allocated[k])+' P';desc.textContent=statDescription(st,k);info.append(title,desc);
   const box=document.createElement('div');box.className='stat-stepper';const n=document.createElement('input');n.type='number';n.min='0';n.step='1';n.max=String(st.remaining||0);n.value=String(statDraft[k]||0);n.disabled=st.admin;n.setAttribute('aria-label',statMeta[k][0]+' 배분 포인트');n.oninput=()=>setStatCount(k,n.value);statInputs[k]=n;
   function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=st.admin;b.onclick=fn;return b;}
   box.append(button('−1',()=>setStatCount(k,(statDraft[k]||0)-1)),n,button('+1',()=>setStatCount(k,(statDraft[k]||0)+1)),button('최대',()=>setStatCount(k,st.remaining)));row.append(info,box);$('statRows').append(row);
 }
 }
 updateStatDraft();
}
$('openStats').onclick=()=>{if(!state||state.arena?.match)return;statDraft={};statSignature='';$('statFeedback').textContent='';openPanel('statPanel');renderStats();};
$('closeStats').onclick=()=>{$('statPanel').hidden=true;statDraft={};$('map').focus();};
$('statClear').onclick=()=>{statDraft={};for(const n of Object.values(statInputs))n.value='0';updateStatDraft();};
$('statForm').onsubmit=async e=>{e.preventDefault();if(!state||state.arena?.match||!statSum()||pending.has('statFeedback'))return;const values=Object.fromEntries(Object.entries(statDraft).filter(([k,v])=>v>0));$('statApply').disabled=true;const result=await action('stat_allocate',{values},'statFeedback');if(result){statDraft={};statSignature='';}renderStats();};
const appearanceOptions={
 body:['체형', [['balanced','균형형'],['slender','날렵형'],['strong','강인형']]],
 skin:['피부색',[['fair','밝은'],['warm','따뜻한'],['tan','구릿빛'],['deep','짙은'],['porcelain','도자기빛'],['olive','올리브빛']]],
 hair:['헤어스타일',[['short','짧은 머리'],['swept','올린 머리'],['long','긴 머리'],['braid','땋은 머리'],['shaved','삭발'],['bob','단발'],['ponytail','포니테일'],['spiky','뾰족한 머리'],['asym','비대칭 앞머리'],['wolfcut','울프컷']]],
 hair_color:['머리색',[['black','흑발'],['brown','갈색'],['blond','금발'],['silver','은발'],['auburn','적갈색'],['rose','장밋빛'],['midnight','미드나이트'],['white','백발']]],
 eyes:['눈동자',[['brown','갈색'],['blue','파랑'],['green','초록'],['gray','회색'],['violet','보라'],['amber','호박색'],['ice','얼음빛']]],
 cloak:['망토',[['none','없음'],['navy','남색'],['crimson','붉은색'],['forest','숲빛'],['ivory','아이보리'],['obsidian','흑요석'],['azure','푸른빛'],['plum','자두빛']]],
 face:['얼굴형',[['classic','균형'],['soft','부드러운'],['sharp','날렵한']]],
 outfit:['의상 스타일',[['armored','기사 갑옷'],['robe','마도사 로브'],['scout','정찰자 코트']]],
 accent:['장식 색상',[['gold','금빛'],['silver','은빛'],['jade','비취'],['ruby','루비'],['azure','청금']]],
 accessory:['액세서리',[['none','없음'],['earrings','귀걸이'],['circlet','티아라'],['scar','흉터'],['pendant','펜던트']]],
 style:['날렵함',[['soft','1단계 · 부드러운 애니'],['sharp','2단계 · 자연스러운 애니 (기본)'],['razor','3단계 · 날렵한 애니']]]
};
let appearanceAngle=0,appearanceCloseup=false,appearancePose=0,previewAttackStart=0,appearanceRenderer=null,appearanceInitialized=false,appearanceRAF=0;
for(const [key,[title,options]] of Object.entries(appearanceOptions)){const field=document.createElement('div'),lab=document.createElement('label'),sel=document.createElement('select');field.className='appearance-field';lab.textContent=title;lab.htmlFor='appearance-'+key;sel.id=lab.htmlFor;for(const [value,name] of options){const opt=document.createElement('option');opt.value=value;opt.textContent=name;sel.append(opt);}field.append(lab,sel);$('appearanceFields').append(field);sel.onchange=queueAppearance;}
function selectedAppearance(){return Object.fromEntries(Object.keys(appearanceOptions).map(k=>[k,$('appearance-'+k).value]));}
function setAppearance(v){for(const k of Object.keys(appearanceOptions))$('appearance-'+k).value=v[k]||window.CrazyWorld3D.AVATAR_DEFAULT[k];}
function queueAppearance(){if(appearanceRAF)return;appearanceRAF=requestAnimationFrame(()=>{appearanceRAF=0;if($('appearancePanel').hidden||!state)return;
 const a=selectedAppearance(),model={...state.me,...state.players.find(x=>x.name===state.me.name),appearance:a,pose:appearancePose};
 if(!appearanceInitialized){appearanceInitialized=true;appearanceRenderer=window.CrazyWorld3D.create($('appearancePreviewGL'),$('appearancePreview'));}
 const drawn=appearanceRenderer?.drawPreview(model,appearanceAngle,appearanceCloseup);$('appearancePreviewGL').hidden=!drawn;
 if(!drawn)window.CrazyWorld3D.paintAvatar($('appearancePreview'),model,appearanceAngle,0,appearanceCloseup);
});}
$('openAppearance').onclick=()=>{if(!state||state.arena?.match)return;setAppearance(state.me.appearance||{});appearanceAngle=0;appearanceCloseup=false;appearancePose=0;previewAttackStart=0;$('appearanceZoom').textContent='얼굴 확대';$('appearanceFeedback').textContent='';openPanel('appearancePanel');queueAppearance();};
$('closeAppearance').onclick=()=>{$('appearancePanel').hidden=true;$('map').focus();};
$('appearanceReset').onclick=()=>{setAppearance(window.CrazyWorld3D.AVATAR_DEFAULT);queueAppearance();};
$('appearanceLeft').onclick=()=>{appearanceAngle-=Math.PI/4;queueAppearance();};
$('appearanceRight').onclick=()=>{appearanceAngle+=Math.PI/4;queueAppearance();};
$('appearanceZoom').onclick=()=>{appearanceCloseup=!appearanceCloseup;$('appearanceZoom').textContent=appearanceCloseup?'전신 보기':'얼굴 확대';queueAppearance();};
$('appearanceRandom').onclick=()=>{for(const [key,[,opts]] of Object.entries(appearanceOptions))$('appearance-'+key).value=opts[Math.floor(Math.random()*opts.length)][0];queueAppearance();};
$('appearanceAnime').onclick=()=>{const v=selectedAppearance();setAppearance({...v,style:'sharp',body:'balanced',face:'classic'});queueAppearance();};
$('appearanceAttack').onclick=()=>{if(previewAttackStart)return;appearanceCloseup=false;$('appearanceZoom').textContent='얼굴 확대';previewAttackStart=performance.now();const start=previewAttackStart;function play(t){if(previewAttackStart!==start)return;if($('appearancePanel').hidden){previewAttackStart=0;appearancePose=0;return;}const pose=window.CrazyWorld3D.poseFrame({start},t);if(appearancePose!==pose){appearancePose=pose;queueAppearance();}if(t-start<320)requestAnimationFrame(play);else{previewAttackStart=0;appearancePose=0;queueAppearance();}}requestAnimationFrame(play);};

let previewPointer=null;
for(const pc of [$('appearancePreview'),$('appearancePreviewGL')]){
 pc.addEventListener('pointerdown',e=>{if(e.button!==0)return;previewPointer={id:e.pointerId,x:e.clientX};pc.setPointerCapture(e.pointerId);});
 pc.addEventListener('pointermove',e=>{if(previewPointer?.id!==e.pointerId)return;appearanceAngle+=(e.clientX-previewPointer.x)*.012;previewPointer.x=e.clientX;queueAppearance();});
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])pc.addEventListener(ev,e=>{if(previewPointer?.id===e.pointerId)previewPointer=null;});
}

$('appearanceForm').onsubmit=async e=>{e.preventDefault();if(!state||state.arena?.match)return;const b=$('appearanceSave');b.disabled=true;try{await action('appearance_save',{appearance:selectedAppearance()},'appearanceFeedback');}finally{b.disabled=false;}};

// Mobile analog stick uses independent pointer capture: move and attack at once.
const joy=$('joystick');
let joyId=null;
function joyMove(e){const r=joy.getBoundingClientRect(),radius=r.width*.38,dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,len=Math.hypot(dx,dy),scale=Math.max(1,len/radius);joystick={x:len<7?0:dx/scale/radius,y:len<7?0:dy/scale/radius};$('joystickKnob').style.transform='translate(calc(-50% + '+(dx/scale)+'px),calc(-50% + '+(dy/scale)+'px))';}
joy.addEventListener('pointerdown',e=>{if(joyId!==null)return;e.preventDefault();joyId=e.pointerId;joy.setPointerCapture(e.pointerId);joyMove(e);});
joy.addEventListener('pointermove',e=>{if(e.pointerId===joyId)joyMove(e);});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])joy.addEventListener(ev,e=>{if(e.pointerId===joyId){joyId=null;stopJoystick();}});
window.addEventListener('blur',()=>{joyId=null;stopJoystick();lookGesture=null;});
canvas.addEventListener('pointerdown',e=>{if(!state||!world3d||$('world3d').hidden||e.button!==0||lookGesture)return;lookGesture={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{const g=lookGesture;if(!g||g.id!==e.pointerId)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(g.moved||Math.abs(dx)+Math.abs(dy)>4){g.moved=true;lookYaw=(lookYaw+dx*.009*prefs.sense/100)%(Math.PI*2);lookPitch=Math.max(-.48,Math.min(.36,lookPitch-dy*.004*prefs.sense/100));g.x=e.clientX;g.y=e.clientY;}});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,e=>{if(lookGesture?.id===e.pointerId){if(lookGesture.moved)suppressCanvasClick=performance.now()+350;lookGesture=null;}});
try{if(localStorage.getItem('crazy-camera-mode')==='first')cameraMode='first';}catch{}
let lastCanvasShape='',lastResizeCheck=0,lastResizeGL=null;
function resizeGameCanvas(){const gl=!!world3d&&!$('world3d').hidden,t=performance.now();if(lastResizeGL===gl&&t-lastResizeCheck<400)return;lastResizeGL=gl;lastResizeCheck=t;const box=canvas.getBoundingClientRect(),w=gl?Math.max(420,Math.min(960,Math.round(box.width*1.25))):960,h=gl?Math.max(1,Math.round(w*box.height/Math.max(1,box.width))):600,key=gl+':'+h+':'+w;if(key===lastCanvasShape)return;lastCanvasShape=key;W=w;H=h;canvas.width=W;canvas.height=H;arenaBackdrop.clear();updateCameraUI();}
window.addEventListener('resize',()=>{lastResizeCheck=0;});
let quality='high',fps=0,frameCount=0,fpsAt=performance.now(),worldSlow=0,worldFast=0,worldAutoLow=false;
const defaultPrefs={mode:'auto',effects:'full',sense:85,volume:55,sound:true,music:true,stats:true};
let prefs={...defaultPrefs};
try{prefs={...prefs,...JSON.parse(localStorage.getItem('dawnPrefs')||'{}')}}catch{}
function savePrefs(){try{localStorage.setItem('dawnPrefs',JSON.stringify(prefs));}catch{}}
function isLow(arena=false){return prefs.mode==='low'||(prefs.mode==='auto'&&(arena?arenaLow:worldAutoLow));}
function showStats(){
 const label=fps+' FPS · '+latency+' ms';
 $('performance').textContent=label;
 $('liveStats').textContent=(world3d?(isLow(!!state?.arena?.match)?'성능 우선':'선명하게'):'2D 호환')+'  ·  '+fps+' FPS  ·  최근 응답 '+lastRTT+' ms';
}
function reflectPrefs(){
 $('prefQuality').value=prefs.mode;$('prefEffects').value=prefs.effects;$('prefSense').value=prefs.sense;$('prefVol').value=prefs.volume;
 $('prefSound').checked=prefs.sound;$('prefMusic').checked=prefs.music;$('prefStats').checked=prefs.stats;
 $('prefView').value=cameraMode;$('prefView').disabled=$('prefQuality').disabled=!world3d;
 $('senseLabel').textContent=prefs.sense+'%';$('volLabel').textContent=prefs.volume+'%';
 $('performance').hidden=!prefs.stats;showStats();
}
function applyPrefs(){
 quality=prefs.mode==='low'?'low':'high';world3d?.setQuality(isLow()?'low':'high');
 $('quality').textContent=world3d?({auto:'자동',high:'고화질',low:'절전'})[prefs.mode]:'2D 호환';
 const target={...prefs};if(soundOn!==target.sound)$('soundBtn').click();if(musicOn!==target.music)$('musicBtn').click();prefs=target;
 $('volume').value=prefs.volume;FX?.setVolume(prefs.volume/100);FX?.setLite?.(prefs.effects==='lite');
 reflectPrefs();savePrefs();
}
function openPrefs(){if(!state||document.querySelector('dialog[open]'))return;
 keys.clear();touch.clear();stopJoystick();lookGesture=null;wakeSync();reflectPrefs();$('quickPrefs').showModal();}
$('prefsButton').onclick=$('panelPrefs').onclick=openPrefs;
$('prefsClose').onclick=()=>$('quickPrefs').close();
$('quickPrefs').addEventListener('close',()=>{if(state&&sceneFocused)$('map').focus({preventScroll:true});});
$('prefNews').onclick=()=>{$('quickPrefs').close();openUpdates();};
$('prefReset').onclick=()=>{prefs={...defaultPrefs};if(cameraMode==='first')toggleCamera();applyPrefs();};
$('quickPrefs').oninput=()=>{
 prefs={mode:$('prefQuality').value,effects:$('prefEffects').value,sense:+$('prefSense').value,volume:+$('prefVol').value,sound:$('prefSound').checked,music:$('prefMusic').checked,stats:$('prefStats').checked};
 if(cameraMode!==$('prefView').value)toggleCamera();applyPrefs();
};
for(const id of ['musicBtn','soundBtn','volume'])$(id).addEventListener(id==='volume'?'input':'click',()=>{prefs.sound=soundOn;prefs.music=musicOn;prefs.volume=+$('volume').value;savePrefs();});
window.addEventListener('keydown',e=>{if(e.code!=='KeyO'||e.repeat||e.metaKey||e.ctrlKey||e.altKey||!state)return;
 if($('quickPrefs').open){$('quickPrefs').close();return;}
 if(!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))openPrefs();});
$('quality').onclick=()=>{prefs.mode=({auto:'high',high:'low',low:'auto'})[prefs.mode];applyPrefs();$('map').focus({preventScroll:true});};
applyPrefs();
if(!world3d){$('world3d').hidden=true;$('quality').textContent='입체 호환 모드';}updateCameraUI();
canvas.addEventListener('click',e=>{if(performance.now()<suppressCanvasClick||!state)return;if(state.arena?.match){if(!world3d||$('world3d').hidden){const fs=state.arena.match.fighters,f=fs.find(v=>v.name===state.me.name),g=fs.find(v=>v!==f);if(f&&g)lookYaw=Math.atan2(g.x-f.x,f.y-g.y);}return;}const hit=world3d?.hitBuilding?.(e);if(hit){if(hit.startsWith('npc:'))openNPC(hit.slice(4));else if(hit==='shop')openPanel('shopPanel');return;}if(world3d&&!$('world3d').hidden)return;const b=canvas.getBoundingClientRect(),me=state.me,ox=Math.max(0,Math.min(state.world.width-W,me.x-W/2)),oy=Math.max(0,Math.min(state.world.height-H,me.y-H/2));const x=ox+(e.clientX-b.left)/b.width*W,y=oy+(e.clientY-b.top)/b.height*H;lookYaw=Math.atan2(x-me.x,me.y-y);const npc=fieldNPCs().find(n=>Math.hypot(x-n.x,y-n.y)<48);if(npc){openNPC(npc.id);return;}if(y%4000>1850&&y%4000<1935&&x%6400>3050&&x%6400<3150)openPanel('shopPanel');});
const sectorOffsets=[[1,0,0],[2,6400,0],[3,6400,4000],[4,0,4000]];
// Realm-specific scenery for devices without WebGL; gameplay coordinates stay unchanged.
let fallbackTerrain=null;
function drawRealmTerrainCached(world,ox,oy){
 const pad=160,baseX=Math.floor(ox/pad)*pad,baseY=Math.floor(oy/pad)*pad,key=world.realm+':'+baseX+':'+baseY;
 if(!fallbackTerrain||fallbackTerrain.key!==key){const b=document.createElement('canvas');b.width=W+pad;b.height=H+pad;const c=b.getContext('2d');c.translate(-baseX,-baseY);for(const [sector,x,y] of sectorOffsets){if(x+6400<=baseX||x>=baseX+b.width||y+4000<=baseY||y>=baseY+b.height)continue;c.save();c.beginPath();c.rect(x,y,6400,4000);c.clip();c.translate(x,y);const local={realm:sector,width:6400,height:4000,regions:world.regions.filter(r=>r.sector===sector).map(r=>({...r,id:r.biome,x:r.x-x,y:r.y-y,bounds:r.bounds.map((v,i)=>v-(i<2?x:y))}))};drawRealmTerrain(local,baseX-x,baseY-y,c,b.width,b.height);c.restore();}fallbackTerrain={key,b,baseX,baseY};}
 ctx.drawImage(fallbackTerrain.b,fallbackTerrain.baseX,fallbackTerrain.baseY);
}
function drawRealmTerrain(world,ox,oy,ctx=canvas.getContext('2d'),W=960,H=600){
 const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),w,h);},label=(s,x,y,color='#fff',size=12)=>{ctx.font='bold '+size+'px system-ui';ctx.textAlign='center';ctx.fillStyle='#142028';ctx.fillText(s,x+1,y+2);ctx.fillStyle=color;ctx.fillText(s,x,y);},tree=(x,y)=>{rect(x-5,y-6,10,22,'#674f3e');rect(x-22,y-34,44,29,'#254f3b');rect(x-15,y-45,30,30,'#38704b');rect(x-11,y-41,9,14,'#58935f');};

 const realm=world.realm||1,th=realm===2?{bg:'#262746',road:'#514968',floor:'#423b62',tile:'#585079',accent:'#c495ff',building:'#302745',roof:'#7853a5'}:realm===3?{bg:'#8bafb0',road:'#e7dcb9',floor:'#c7d7d2',tile:'#e9e7d3',accent:'#ffe7a0',building:'#d9ded5',roof:'#bf994e'}:realm===4?{bg:'#34434b',road:'#67777d',floor:'#46545c',tile:'#53666e',accent:'#f5a65a',building:'#35434c',roof:'#9b6945'}:{bg:'#2e4c3b',road:'#a59376',floor:'#74896c',tile:'#8a997e',accent:'#dbb47c',building:'#996e44',roof:'#dbb47c'};
 const ring=(x,y,r,co,w=3)=>{ctx.beginPath();ctx.ellipse(x,y,r,r*.63,0,0,Math.PI*2);ctx.strokeStyle=co;ctx.lineWidth=w;ctx.stroke();};
 const gem=(x,y,h,co)=>{ctx.beginPath();ctx.moveTo(x,y-h);ctx.lineTo(x+h*.23,y-h*.55);ctx.lineTo(x+h*.15,y);ctx.lineTo(x-h*.15,y);ctx.lineTo(x-h*.23,y-h*.55);ctx.closePath();ctx.fillStyle=co;ctx.fill();ctx.strokeStyle='#ffffff55';ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.moveTo(x,y-h);ctx.lineTo(x,y);ctx.stroke();};
 const biomes=realm!==1?window.CrazyWorld3D?.BIOMES||{}:{},at=(x,y)=>world.regions.find(r=>x>=r.bounds[0]&&x<=r.bounds[1]&&y>=r.bounds[2]&&y<=r.bounds[3]);
 const oval=(x,y,rx,ry,co)=>{ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=co;ctx.fill();};
 const line=(x,y,dx,dy,c,w=3)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();};
 const pylon=(x,y,b,h=50)=>{rect(x-15,y-3,30,7,b.light);rect(x-10,y-h,20,h,b.obj);rect(x-15,y-h,30,7,b.accent);};
 const decor=(x,y,b,n)=>{
   const a=b.accent,c=b.obj,l=b.light;
   switch(b.form){
   case 'pipes':rect(x-7,y-45,14,45,c);rect(x-11,y-47,22,8,a);rect(x,y-40,28,9,c);rect(x+22,y-35,7,31,l);break;
   case 'archive':rect(x-21,y-53,42,53,c);for(let k=0;k<3;k++)rect(x-15,y-45+k*13,30,4,a);break;
   case 'rail':rect(x-20,y-25,40,4,l);rect(x-20,y-6,40,4,l);for(let k=0;k<5;k++)rect(x-18+k*9,y-30,3,31,c);break;
   case 'reactor':pylon(x,y,b,52);for(let k=0;k<3;k++)rect(x-11,y-42+k*14,22,4,a);break;
   case 'signal':rect(x-3,y-65,6,65,c);for(let k=0;k<3;k++)ring(x,y-53+k*13,20-k*3,a,2);oval(x,y-66,5,5,a);break;
   case 'starwood':rect(x-5,y-42,10,44,c);oval(x,y-46,29,23,l);for(let k=0;k<4;k++)oval(x-19+k*13,y-44-(k%2)*13,3,3,a);break;
   case 'ruins':pylon(x,y,b,39);rect(x+12,y-20,24,19,c);rect(x+18,y-9,30,9,l);break;
   case 'meadow':for(let k=0;k<6;k++)line(x-22+k*8,y,k%2?3:-4,-12-k%3*5,k%3?a:c,3);break;
   case 'fortress':rect(x-24,y-48,48,48,c);for(let k=0;k<3;k++)rect(x-24+k*18,y-57,12,12,l);rect(x-5,y-33,10,18,a);break;
   case 'ravine':oval(x,y-18,18,34,c);oval(x+16,y-12,12,21,l);break;
   case 'dunes':oval(x,y,39,16,l);if(n%3===0){ctx.beginPath();ctx.moveTo(x,y-58);ctx.lineTo(x+23,y);ctx.lineTo(x-23,y);ctx.fillStyle=c;ctx.fill();}break;
   case 'ice':oval(x,y,32,15,a);gem(x,y,67,b.obj);gem(x+19,y,38,a);break;
   case 'lava':oval(x,y,34,17,a);oval(x,y,19,10,'#ffcc58');rect(x-16,y-37,32,37,c);oval(x,y-37,16,7,a);break;
   case 'dragon':oval(x,y,30,18,c);for(let k=0;k<3;k++)gem(x-19+k*19,y-7,39+k*6,a);break;
   case 'chaos':ring(x,y,34,a);pylon(x,y,b,40);gem(x,y-40,30,a);break;
   case 'nebula':rect(x-4,y-27,8,27,c);oval(x,y-32,32,10,l);oval(x,y-47,18,13,a);for(let k=0;k<3;k++)oval(x-24+k*24,y-60-k%2*9,3,3,a);break;
   case 'geode':oval(x,y,31,17,l);for(let k=0;k<4;k++)gem(x-24+k*16,y,29+k*10,k%2?a:c);break;
   case 'storm':pylon(x,y,b,50);oval(x,y-54,8,8,a);ring(x,y,27,a);line(x-27,y,11,-12,a);break;
   case 'temple':pylon(x-16,y,b,54);pylon(x+16,y,b,54);rect(x-32,y-61,64,11,a);break;
   case 'void':oval(x,y,34,20,'#10101a');ring(x,y,29,a);rect(x-16,y-48,32,32,c);rect(x-16,y-30,32,4,a);break;
   case 'meteor':oval(x,y,36,22,c);ring(x,y,29,l,4);oval(x,y-15,20,19,c);line(x-12,y-26,22,23,a,4);break;
   case 'clock':oval(x,y,28,18,l);ring(x,y,27,a);for(let k=0;k<8;k++){let ang=k*Math.PI/4;oval(x+Math.cos(ang)*22,y+Math.sin(ang)*14,2,2,a);}line(x,y,5,-13,c);line(x,y,16,2,c);break;
   case 'eclipse':pylon(x,y,b,35);oval(x,y-51,16,16,a);oval(x,y-51,12,12,'#141523');break;
   case 'sky':oval(x-16,y-12,20,12,c);oval(x+14,y-15,24,13,c);gem(x,y-30,40,a);break;
   case 'oblivion':ring(x,y,31,a);for(let k=0;k<3;k++){rect(x-24+k*19,y-42-k*9,12,37,c);rect(x-24+k*19,y-42-k*9,12,4,a);}break;
   }
 };
 rect(ox,oy,W,H,th.bg);
 for(const r of world.regions){const [x1,x2,y1,y2]=r.bounds;if(x2<ox||x1>ox+W||y2<oy||y1>oy+H)continue;const b=biomes[r.id];rect(x1,y1,x2-x1,y2-y1,b?.ground||r.color);label(r.name,r.x,r.y-65,'#fff1ca',16);}
 for(let y=Math.floor(oy/40)*40;y<oy+H;y+=40)for(let x=Math.floor(ox/40)*40;x<ox+W;x+=40){const b=biomes[at(x+20,y+20)?.id];let n=(x*17+y*13)%97;if((x/40+y/40)%2===0)rect(x,y,40,40,'#0000000c');if(b&&n%4===0){if(['lava','eclipse','ice','void','chaos','storm'].includes(b.form))line(x,y+9,38,20,b.accent,2);else if(['dunes','meadow','ruins','fortress','temple','clock','meteor'].includes(b.form))rect(x+5,y+16,31,2,b.light);else oval(x+12,y+15,3,3,b.light);}}

 rect(2900,1700,600,600,th.floor);rect(2920,1720,560,560,th.tile);rect(3180,0,40,world.height,th.road);rect(0,1980,world.width,40,th.road);
 if(realm!==1){for(const r of [80,140,270])ring(3200,2000,r,th.accent,4);}
 label('상점',3100,1870);
  rect(5710,490,380,320,realm===1?'#48374b':realm===2?'#31213e':'#6c608b');
 if(realm!==1){const b=biomes[realm===2?'abyss':realm===4?'engine':'oblivion'];const a=b?.accent||th.accent;for(const r of [75,115,170])ring(5900,650,r,a,4);}

 label(realm===2?'혼돈의 성역':realm===3?'종언의 성역':realm===4?'영겁의 기관실':'최종 보스 성',5900,510,'#ffdfba',18);
}
let fallbackEntities=new Map();
function fallbackPosition(e,t,input,own=false){const k=e.player||own?'p:'+e.name:'m:'+e.id;let p=fallbackEntities.get(k);if(!p||Math.hypot(p.x-e.x,p.y-e.y)>250){p={x:e.x,y:e.y,t,phase:0};fallbackEntities.set(k,p);if(fallbackEntities.size>800)fallbackEntities.delete(fallbackEntities.keys().next().value);}const dt=Math.min(.05,Math.max(0,(t-p.t)/1000)),ox=p.x,oy=p.y;p.t=t;const a=1-Math.exp(-dt*(own?8:12));let dx=(e.x-p.x)*a,dy=(e.y-p.y)*a;if(own){if(input.x||input.y){dx*=.24;dy*=.24;}dx+=input.x*210*dt;dy+=input.y*210*dt;[p.x,p.y]=window.CrazyWorld3D.walkPosition(p.x,p.y,dx,dy,state.world.width,state.world.height);}else{p.x+=dx;p.y+=dy;}const d=Math.hypot(p.x-ox,p.y-oy);p.moving=d>.25;p.phase=(p.phase+d/168)%1;if(d>.25)p.angle=Math.atan2(p.x-ox,p.y-oy);return p;}
let studioFrameAt=0;
function draw(t){if(state&&!document.hidden){wakeSync();if(!$('appearancePanel').hidden&&t-studioFrameAt<100){requestAnimationFrame(draw);return;}studioFrameAt=t;resizeGameCanvas();FX?.tick(state.me,(world3d&&!$('world3d').hidden?world3d.isMoving():state.arena?.match?arenaPositions.get(state.me.name)?.moving:fallbackEntities.get('p:'+state.me.name)?.moving)?{x:1,y:0}:{x:0,y:0},t);frameCount++;if(!$('appearancePanel').hidden){frameCount=0;fpsAt=t;}else if(t-fpsAt>1000){fps=Math.round(frameCount*1000/(t-fpsAt));fpsAt=t;frameCount=0;if(state.arena?.match){arenaSlow=fps<43?arenaSlow+1:0;arenaFast=fps>=55?arenaFast+1:0;if(arenaSlow>=2)arenaLow=true;if(arenaFast>=8)arenaLow=false;}else{worldSlow=fps<44?worldSlow+1:0;worldFast=fps>=55?worldFast+1:0;if(worldSlow>=3)worldAutoLow=true;if(worldFast>=15)worldAutoLow=false;world3d?.setQuality(isLow()?'low':'high');}showStats();}
if(state.arena?.match){drawArena(t);requestAnimationFrame(draw);return;}
if(world3d&&world3d.draw(state,movement(),t,cameraOptions())){$('world3d').hidden=false;requestAnimationFrame(draw);return;}
$('world3d').hidden=true;resizeGameCanvas();const {me,players,mobs,world}=state;const input=movement(),fp=fallbackPosition(me,t,input,true);const ox=Math.max(0,Math.min(world.width-W,fp.x-W/2)),oy=Math.max(0,Math.min(world.height-H,fp.y-H/2));ctx.save();ctx.clearRect(0,0,W,H);ctx.translate(-ox,-oy);drawRealmTerrainCached(world,ox,oy);for(const b of window.CrazyWorld3D.nearbyColliders(ox,oy,W,H)){ctx.fillStyle='#283a42';if(b[4]===3||b[4]===4){const points=window.CrazyWorld3D.collisionPolygon(b);ctx.beginPath();for(let i=0;i<points.length;i++){if(i===0)ctx.moveTo(...points[i]);else ctx.lineTo(...points[i]);}ctx.closePath();ctx.fill();}else if(b[4]===1){ctx.beginPath();ctx.ellipse((b[0]+b[2])/2,(b[1]+b[3])/2,(b[2]-b[0])/2,(b[3]-b[1])/2,0,0,Math.PI*2);ctx.fill();}else if(b[4]===2){ctx.save();ctx.translate(b[5],b[6]);ctx.rotate(-b[9]);ctx.fillRect(-b[7],-b[8],b[7]*2,b[8]*2);ctx.restore();}else rect(b[0],b[1],b[2]-b[0],b[3]-b[1],'#283a42');}
for(const n of fieldNPCs()){if(!n.unlocked||n.x<ox-60||n.x>ox+W+60||n.y<oy-60||n.y>oy+H+60)continue;rect(n.x-11,n.y-18,22,27,'#d4a65c');rect(n.x-9,n.y-30,18,15,'#f4d1aa');rect(n.x-13,n.y-33,26,7,'#554c77');label((state.tutorial?.target?.id===n.id?'◆':n.progress!==null&&n.progress>=n.goal?'?':'!')+' '+n.name,n.x,n.y-44,'#ffe48b',13);}
const all=[...players.map(p=>({...p,player:true})),...mobs].sort((a,b)=>a.y-b.y);for(const p of all){const pp=p.player&&p.name===me.name?fp:fallbackPosition(p,t,input);let {x,y}=pp;if(x<ox-160||x>ox+W+160||y<oy-160||y>oy+H+160)continue;const own=p.name===me.name&&p.player;let r=['boss','abyss','oblivion','engine'].includes(p.kind)?30:p.kind==='guardian'?23:17;if(p.strike)FX?.mobSector(ctx,(x,y)=>[x,y],p.x,p.y,p.strike,.7);if(p.warning){ctx.fillStyle='#ff2a2940';ctx.strokeStyle='#ff6560';ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,155,0,Math.PI*2);ctx.fill();ctx.stroke();}ctx.fillStyle='#08181388';ctx.beginPath();ctx.ellipse(x,y+12,r,7,0,0,Math.PI*2);ctx.fill();if(p.player){const strike=FX?.attackPose(p.name,t),pose=window.CrazyWorld3D.poseFrame(strike,t),sprite=window.CrazyWorld3D.sprite(p,strike?.angle??pp.angle??-.18,pose,!pose&&pp.moving?1+Math.floor(pp.phase*6):0),sw=55,sh=sw*sprite.height/sprite.width;ctx.drawImage(sprite,x-sw/2,y-sh*.91+(pp.moving?Math.sin(pp.phase*Math.PI*4)*1.6:0),sw,sh);label(p.name+(p.admin?' ADMIN Lv.∞':' Lv.'+p.level),x,y-42,own?'#96e4ff':'#ffe5a2');}else{const color={slime:'#8ad871',potato:'#e0ab68',chicken:'#f3de8e',boss:'#d25c64',guardian:'#8d84b7',wolf:'#a6b6be',golem:'#b09267',ice:'#93ddf3',fire:'#f78746',dragon:'#9f80d6',astral:'#83c6d9',ruin:'#b7a79a',beast:'#8ebeb0',knight:'#6d739b',shadow:'#534977',titan:'#bdaa85',frost:'#bee9ef',inferno:'#d96362',wyrm:'#9d7bde',abyss:'#782b90',nebula:'#7f9ae4',crystal:'#b998ef',storm:'#75c8dc',sanctum:'#e6c06b',void:'#7160a1',meteor:'#cc8467',eternal:'#b9e8ef',eclipse:'#e96988',celestial:'#9d90ee',oblivion:'#9d4ed9',rustwood:'#67a98a',foundry:'#df773f',archive:'#8f9ad1',rail:'#ac8a65',reactor:'#4de2e9',glass:'#d8c4a2',frozenlab:'#a4dcea',signal:'#b99ddd',airship:'#a1acb9',engine:'#db7756'}[p.kind];rect(x-r,y-r*.8,r*2,r*1.4,color);rect(x-r*.65,y-r,r*1.3,8,color);rect(x-r*.55,y-r*.35,6,8,'#202338');rect(x+r*.25,y-r*.35,6,8,'#202338');rect(x-5,y+2,10,4,'#563841');if(['boss','abyss','oblivion','engine'].includes(p.kind)){rect(x-20,y-45,40,13,'#ffd163');for(let i=0;i<3;i++)rect(x-20+i*15,y-53,9,13,'#ffd163');}label(p.name,x,y-r-(['boss','abyss','oblivion','engine'].includes(p.kind)?30:17),'#fff0cf',11);}let bw=['boss','abyss','oblivion','engine'].includes(p.kind)?65:38;rect(x-bw/2,y-(p.player?38:['boss','abyss','oblivion','engine'].includes(p.kind)?22:25),bw,4,'#121827');rect(x-bw/2,y-(p.player?38:['boss','abyss','oblivion','engine'].includes(p.kind)?22:25),bw*p.hp/p.maxhp,4,p.player?'#76e4a3':'#ff8580');}ctx.restore();FX?.draw(ctx,(x,y,h=0)=>[x-ox,y-oy-h],t,quality==='low');}requestAnimationFrame(draw);}requestAnimationFrame(draw);api('state').then(enter).catch(()=>{});

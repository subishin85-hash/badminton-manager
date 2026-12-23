import transport from './transport.js?v=20261222-fixes';
const $=id=>document.getElementById(id),Engine=window.AutomationEngine;
let state=null,actor=transport.getActor(),pending=null,busy=false,online=false,finishId=null,previousGame=null;
let stopWatch=()=>{},watchGeneration=0;
const sideSelected=new Set();
const finishConfirmKey='automationSkipFinishConfirmDate:'+transport.clubId;
function localDateKey(){const d=new Date();return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;}
function skipFinishConfirmation(){try{return localStorage.getItem(finishConfirmKey)===localDateKey();}catch{return false;}}
function rememberFinishConfirmation(){try{localStorage.setItem(finishConfirmKey,localDateKey());}catch{message('브라우저에서 설정을 저장할 수 없어 다음 경기에도 확인창이 표시됩니다.');}}
try{pending=JSON.parse(sessionStorage.getItem('automationPending:'+transport.clubId) || 'null');}catch{sessionStorage.removeItem('automationPending:'+transport.clubId);}
const admin=()=>actor?.role==='admin';
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function message(text,error=false){$('message').textContent=text;$('message').hidden=!text;$('message').classList.toggle('error',error);}
function button(text,action,data={},disabled=false){const n=el('button',text);n.type='button';n.dataset.action=action;for(const [k,v]of Object.entries(data))n.dataset[k]=v;n.disabled=disabled||busy||!!pending||!online;return n;}
function acceptState(next){
 actor=transport.getActor();
 if(!next){state=null;for(const id of ['courts','queue','waitingPlayers','restPlayers','history','personalActions'])$(id).replaceChildren();for(const id of ['adminControls','personal','sideSelection','editPanel','manualPanel'])$(id).hidden=true;$('sessionMeta').textContent='오늘 운동 연결을 기다리고 있습니다.';$('connection').textContent='관리자가 오늘 운동의 코트 관리 화면을 열면 자동 연결됩니다.';return;}
 if(state?.sessionId===next.sessionId&&next.revision<state.revision)return;state=next;draw();
}
async function send(type,data={}){
 if(busy||pending){message('이전 요청의 처리를 먼저 확인해주세요.',true);return;}
 if(!online){message('연결이 끊겼습니다. 연결 복구 후 다시 눌러주세요.',true);return;}
 const envelope={clubId:transport.clubId,requestId:crypto.randomUUID(),command:{type,...data,sessionId:state.sessionId,expectedRevision:state.revision}};
 pending=envelope;sessionStorage.setItem('automationPending:'+transport.clubId,JSON.stringify(pending));await executePending();
}
async function executePending(){
 if(!pending||busy)return;busy=true;draw();
 try{
  const response=await transport.command(pending);pending=null;sessionStorage.removeItem('automationPending:'+transport.clubId);acceptState(response.state);
  message(response.result==='already-finished'?'이미 종료된 경기입니다. 중복 집계하지 않았습니다.':response.result==='finish-restored'?'종료를 취소하고 배정·횟수를 복구했습니다. 자동 운영은 일시정지했습니다.':'저장했습니다.');
 }catch(error){
  if(error.code && !['unavailable','internal','unknown'].includes(error.code)){pending=null;sessionStorage.removeItem('automationPending:'+transport.clubId);try{acceptState(await transport.getState());}catch{}}
  message(error.code==='aborted'?'다른 기기의 변경 또는 참석 명단을 불러왔습니다. 내용을 확인하고 다시 시도해주세요.':error.message,true);
 }finally{busy=false;draw();}
}
function setPlayerGender(n,p){n.dataset.gender=p?.gender==='남'?'male':p?.gender==='여'?'female':'unspecified';return n;}
function playerSlot(id){const p=state.players.find(p=>p.id===id),n=el('div',undefined,'player');setPlayerGender(n,p);n.append(el('strong',p?.name || '선수 정보 없음'),el('small',`${p?.grade || '급수 미지정'} · ${p?.gender || '성별 미지정'} · ${p?.gamesPlayed || 0}경기`));return n;}
function teams(ids){const field=el('div',undefined,'court-field');for(const team of [ids.slice(0,2),ids.slice(2)]){const t=el('div',undefined,'team');team.forEach(id=>t.append(playerSlot(id)));field.append(t);if(team[0]===ids[0])field.append(el('div','VS','vs'));}return field;}
function draw(){
 if(!state)return;
 actor=transport.getActor();drawNavigation();
 $('participantGate').hidden=actor?.role!=='viewer';$('attendLink').href=new URL('../join.html?club='+encodeURIComponent(transport.clubId),import.meta.url).href;
 const ended=state.status==='ended',blocked=busy||!!pending||!online;
 $('title').textContent=state.name;$('sessionMeta').textContent=`${state.date} · ${state.courts.length}코트 · ${ended?'운동 종료':'운동 진행 중'}`;
 $('identity').textContent=actor?actor.role==='admin'?'관리자':actor.role==='participant'?'참가자':'관람자':'시험 역할 선택 필요';
 for(const id of ['adminControls','manualPanel','editPanel'])$(id).hidden=!admin();
 drawUndo();drawCountOptions();
 $('resetForm').hidden=!admin() || transport.supportsReset===false;$('operationStatus').textContent=state.notice;
 $('retryPanel').hidden=!pending;$('retryBtn').disabled=busy||!online;
 $('autoStart').disabled=blocked||ended||state.auto;$('pause').disabled=blocked||ended||!state.auto;$('prepare').disabled=blocked||ended||state.auto;
 $('endSession').hidden=ended;$('endSession').disabled=blocked;$('reopen').hidden=!ended;$('reopen').disabled=blocked;
 for(const n of $('conditionForm').elements)n.disabled=blocked||ended||state.auto;
 $('gradeGap').value=String(state.conditions.gradeGap);$('matchType').value=state.conditions.type;
 $('courts').style.setProperty('--columns',String(state.courts.length<=5?state.courts.length:state.courts.length>=9?5:4));
 $('courts').replaceChildren();$('courtJump').replaceChildren();
 const mine=Engine.currentGames(state).find(g=>actor?.role==='participant'&&g.players.includes(actor.playerId));
 for(const court of state.courts){
  const n=el('article',undefined,'court'+(!court.active?' inactive':'')+(mine && mine.id===court.game?.id?' my-court':''));n.id='court-'+court.no;
  const heading=el('div',undefined,'court-heading');heading.append(el('h3',court.no+'번 코트'));
  if(admin())heading.append(button(court.active?'활성':'비활성','COURT_ACTIVE',{courtNo:court.no,value:!court.active},ended||!!court.game));n.append(heading);
  if(court.game){n.append(teams(court.game.players));if(admin()||mine?.id===court.game.id){const b=button(admin()?'경기 종료':'내 경기 종료','finish',{gameId:court.game.id},ended);b.classList.add('finish');n.append(b);}n.append(el('p','진행 경기 #'+court.game.id.split('-g').at(-1),'game-id'));}
  else n.append(el('div',ended?'운동 종료':!court.active?'비활성 코트':state.auto?'준비된 다음 경기를 기다리는 중':'비어 있는 코트','empty-field'));
  $('courts').append(n);const a=el('a',court.no+'번');a.href='#'+n.id;$('courtJump').append(a);
 }
 drawQueue(ended);drawSidePlayers(ended);drawRoster(ended);drawPersonal(mine,ended);drawHistory();
 const selected=$('demoPlayer').value;
 $('demoPlayer').replaceChildren(...state.players.map(p=>{const o=new Option(p.name,p.id);return o;}));if(state.players.some(p=>p.id===selected))$('demoPlayer').value=selected;
 $('manualPlayers').replaceChildren();const reserved=Engine.queuedIds(state);
 for(const p of state.players.filter(p=>p.present&&!p.rest&&!p.restAfterGame&&!p.leaveAfterGame&&!reserved.has(p.id))){const label=el('label');const input=document.createElement('input');input.type='checkbox';input.name='manualPlayer';input.value=p.id;input.disabled=blocked||ended;label.append(input,document.createTextNode(p.name));$('manualPlayers').append(label);}
 $('manualForm').querySelector('button').disabled=blocked||ended;
 for(const n of $('playerForm').elements)n.disabled=blocked||ended;
}
function drawQueue(ended){
 $('queue').replaceChildren();const diagnostics=Engine.diagnostics(state);
 if(!state.queue.length){$('queue').append(el('p',ended?'종료된 운동입니다.':'준비된 다음 경기가 없습니다. 조건과 참가자 정보를 확인해주세요.','no-items'));return;}
 state.queue.forEach((game,i)=>{
  const d=diagnostics[i],n=el('article',undefined,'queue-card'+(!d.ready?' blocked':''));n.dataset.gameId=game.id;
  n.append(el('h3',`${i+1}순위 · ${d.ready?'출전 준비 완료':d.busy+'명 경기 중'}`));
  n.append(el('p',game.players.slice(0,2).map(id=>state.players.find(p=>p.id===id)?.name).join(' / ')+'  VS  '+game.players.slice(2).map(id=>state.players.find(p=>p.id===id)?.name).join(' / ')));
  n.append(el('p',game.pinnedCourt?'지정: '+game.pinnedCourt+'번 코트':'먼저 끝난 빈 코트로 이동'));
  n.append(el('p',`${game.source==='manual'?'수동 배정':game.source==='import'?'기존 배정':'자동 배정'} · ${game.conditions.gradeGap?'인접 급수':'같은 급수'} · ${{any:'구분 없음',men:'남복',women:'여복',mixed:'혼복'}[game.conditions.type]}`,'condition-note'));
  if(admin()&&!ended){
   const actions=el('div',undefined,'queue-actions');actions.append(button('↑','MOVE_GAME',{gameId:game.id,index:i-1},state.auto||i===0),button('↓','MOVE_GAME',{gameId:game.id,index:i+1},state.auto||i===state.queue.length-1),button('취소','CANCEL_GAME',{gameId:game.id},state.auto));
   const pin=document.createElement('select');pin.setAttribute('aria-label',`${i+1}순위 지정 코트`);pin.dataset.pin=game.id;pin.add(new Option('코트 지정 없음',''));for(const c of state.courts.filter(c=>c.active))pin.add(new Option(c.no+'번 코트',String(c.no)));pin.value=game.pinnedCourt || '';pin.disabled=busy||!!pending||!online;actions.append(pin);
   for(const c of state.courts.filter(c=>c.active&&!c.game&&Engine.ready(state,game,c.no)))actions.append(button(c.no+'번에서 시작','START_GAME',{gameId:game.id,courtNo:c.no}));
   n.append(actions);
  }
  $('queue').append(n);
 });
}
function drawSidePlayers(ended){
 const playing=Engine.playingIds(state),queued=Engine.queuedIds(state);
 const waiting=state.players.filter(p=>p.present&&!p.rest&&!playing.has(p.id)&&!queued.has(p.id));
 const resting=state.players.filter(p=>p.present&&p.rest),visible=new Set([...waiting,...resting].map(p=>p.id));
 for(const id of sideSelected)if(!visible.has(id))sideSelected.delete(id);
 $('sideSelection').hidden=!admin();$('sideSelectedCount').textContent=`선택된 선수 : ${sideSelected.size}명`;
 $('clearSideSelection').disabled=!sideSelected.size;
 $('assignSideSelection').disabled=ended||busy||!!pending||!online||sideSelected.size!==4||[...sideSelected].some(id=>state.players.find(p=>p.id===id)?.rest);
 for(const id of ['moveToWaiting','moveToRest'])$(id).disabled=!admin()||ended||busy||!!pending||!online||!sideSelected.size;
 $('copyPlaying').hidden=!admin();$('copyPlaying').disabled=ended||busy||!!pending||!online;
 const minimum=waiting.length?Math.min(...waiting.map(p=>p.gamesPlayed)):null;
 for(const [id,list]of [['waitingPlayers',waiting],['restPlayers',resting]]){
  $(id).replaceChildren();
  for(const p of [...list].sort((a,b)=>a.gamesPlayed-b.gamesPlayed||a.waitingSince-b.waitingSince||a.name.localeCompare(b.name,'ko'))){
   const n=admin()?button('', 'selectSide',{playerId:p.id},ended):el('div');n.classList.add('side-player');setPlayerGender(n,p);n.dataset.playerId=p.id;
   n.append(el('strong',p.name+(p.grade?' · '+p.grade:'')),el('span','('+p.gamesPlayed+')'));
   n.title=p.name+' · '+p.gamesPlayed+'경기';
   if(admin())n.setAttribute('aria-pressed',String(sideSelected.has(p.id)));
   n.classList.toggle('selected-player',sideSelected.has(p.id));n.classList.toggle('low-game-player',id==='waitingPlayers'&&p.gamesPlayed===minimum);$(id).append(n);
  }
 }
}
async function moveSidePlayers(rest){
 if(!admin()||!sideSelected.size||busy||pending||!online||state.status==='ended')return;
 const ids=[...sideSelected];await send('REST_GROUP',{players:ids,value:rest});sideSelected.clear();draw();
}
function drawRoster(ended){
 const playing=Engine.playingIds(state),queued=Engine.queuedIds(state),query=$('playerSearch').value.trim();
 $('rosterSummary').textContent=`참석 ${state.players.filter(p=>p.present).length}명 · 휴식 ${state.players.filter(p=>p.rest).length}명`;
 $('roster').replaceChildren();
 for(const p of state.players.filter(p=>!query||p.name.includes(query))){
  const n=el('div',undefined,'roster-player');setPlayerGender(n,p);n.append(el('strong',p.name),el('p',`${p.grade || '급수 미지정'} · ${p.gender || '성별 미지정'} · ${p.gamesPlayed}경기`),el('p',!p.present?'퇴장':p.leaveAfterGame?'경기 후 퇴장':p.restAfterGame?'경기 후 휴식':p.rest?'휴식':playing.has(p.id)?'경기 중'+(queued.has(p.id)?' · 다음 경기 준비됨':''):queued.has(p.id)?'다음 경기 대기':'대기'));
  if(admin()){
   const actions=el('div',undefined,'roster-actions');actions.append(button(p.rest||p.restAfterGame?'휴식 해제':'휴식','REST',{playerId:p.id,value:!(p.rest||p.restAfterGame)},ended),button(p.present&&!p.leaveAfterGame?'퇴장':'참석','PRESENT',{playerId:p.id,value:!p.present||p.leaveAfterGame},ended),button('정보 수정','edit',{playerId:p.id},ended));
   const a=el('a','내 참가자 화면 ↗');const url=new URL(location.href);url.searchParams.set('screen','participant');url.searchParams.delete('player');a.href=url.href;a.target='_blank';a.rel='noopener';actions.append(a);n.append(actions);
  }$('roster').append(n);
 }
}
function drawPersonal(mine,ended){
 $('personal').hidden=actor?.role!=='participant';if(actor?.role!=='participant')return;
 const p=state.players.find(p=>p.id===actor.playerId);$('personalName').textContent=p?.name || '승인된 선수 정보를 반영하고 있습니다.';
 const next=state.queue.findIndex(g=>g.players.includes(actor.playerId));
 $('personalStatus').textContent=ended?'오늘 운동이 종료되었습니다.':mine?`${mine.courtNo}번 코트에서 경기 중${next>=0?' · 다음 '+(next+1)+'순위 준비됨':''}`:p?.rest?'휴식 중':!p?'오늘 참석 명단 반영을 기다리고 있습니다.':!p.present?'현재 참석 명단에 없습니다.':next>=0?`다음 경기 ${next+1}순위 · 시작 코트가 정해지면 여기에 표시됩니다.`:'다음 배정을 기다리고 있습니다.';
 $('personalActions').replaceChildren();if(mine&&!ended){const b=button('내 경기 종료','finish',{gameId:mine.id});b.classList.add('danger');$('personalActions').append(b);}
 if(online&&mine?.id!==previousGame){$('personalNotice').textContent=mine?`${mine.courtNo}번 코트 경기 차례입니다.`:'';previousGame=mine?.id || null;}
}
function drawHistory(){
 $('history').replaceChildren();for(const g of [...state.history].reverse().slice(0,20))$('history').append(el('div',`${g.status==='completed'?'종료':g.status==='reverted'?'종료 취소':'배정 취소'} · ${g.courtNo?g.courtNo+'번 코트':'대기 경기'} · ${g.players.map(id=>state.players.find(p=>p.id===id)?.name || id).join(', ')} · ${new Date(g.endedAt).toLocaleTimeString('ko-KR')}`,'history-row'));
}
document.addEventListener('click',async event=>{
 const b=event.target.closest('button[data-action]');if(!b||b.disabled)return;
 const {action,...data}=b.dataset;
 if(action==='selectSide'){if(sideSelected.has(data.playerId))sideSelected.delete(data.playerId);else sideSelected.add(data.playerId);drawSidePlayers(state.status==='ended');return;}
 if(action==='finish'){
  const g=Engine.currentGames(state).find(g=>g.id===data.gameId);if(!g){message('이미 종료되거나 변경된 경기입니다.',true);return;}
  if(skipFinishConfirmation()){await send('FINISH',{gameId:g.id});return;}
  $('skipFinishToday').checked=false;finishId=g.id;$('finishDetail').textContent=`${g.courtNo}번 코트 · ${g.players.map(id=>state.players.find(p=>p.id===id)?.name).join(', ')}`;$('finishDialog').showModal();return;
 }
 if(action==='edit'){const p=state.players.find(p=>p.id===data.playerId);$('editId').value=p.id;$('editName').value=p.name;$('editGrade').value=p.grade;$('editGender').value=p.gender;$('editPanel').querySelector('details').open=true;$('editPanel').scrollIntoView({behavior:'smooth'});return;}
 for(const key of ['courtNo','index'])if(key in data)data[key]=Number(data[key]);if('value'in data)data.value=data.value==='true';await send(action,data);
});
document.addEventListener('change',event=>{const pin=event.target.closest('select[data-pin]');if(pin)send('PIN_GAME',{gameId:pin.dataset.pin,courtNo:pin.value?Number(pin.value):null});});
$('clearSideSelection').onclick=()=>{sideSelected.clear();drawSidePlayers(state.status==='ended');};
$('moveToWaiting').onclick=()=>moveSidePlayers(false);$('moveToRest').onclick=()=>moveSidePlayers(true);
$('assignSideSelection').onclick=async()=>{await send('ADD_GAME',{players:[...sideSelected]});sideSelected.clear();draw();};
$('copyPlaying').onclick=()=>{$('manualPanel').open=true;$('manualPanel').scrollIntoView({behavior:'smooth'});message('경기 중인 선수도 선택해 다음 경기를 만들 수 있습니다. 같은 선수는 다음 경기 한 번만 배정됩니다.');};
document.addEventListener('click',event=>{if(!event.target.closest('button,a,input,select,label')&&event.target.closest('[data-rest-target]'))moveSidePlayers(event.target.closest('[data-rest-target]').dataset.restTarget==='true');});
$('autoStart').onclick=()=>send('AUTO_ON');$('pause').onclick=()=>send('PAUSE');$('prepare').onclick=()=>send('PREPARE');$('retryBtn').onclick=executePending;
$('endSession').onclick=()=>{$('countCurrent').checked=false;$('endDialog').showModal();};
$('reopen').onclick=()=>{if(confirm('경기 횟수는 유지하고 대기열을 비운 상태로 다시 열까요? 자동 운영은 일시정지 상태로 시작합니다.'))send('REOPEN');};
$('finishForm').onsubmit=event=>{if(event.submitter?.value==='finish'){event.preventDefault();if($('skipFinishToday').checked)rememberFinishConfirmation();$('finishDialog').close();send('FINISH',{gameId:finishId});}};
$('endForm').onsubmit=event=>{if(event.submitter?.value==='end'){event.preventDefault();$('endDialog').close();send('END_SESSION',{countCurrent:$('countCurrent').checked});}};
$('conditionForm').onsubmit=event=>{event.preventDefault();send('CONFIG',{gradeGap:Number($('gradeGap').value),matchType:$('matchType').value,clearQueue:$('clearQueue').checked});};
$('manualForm').onsubmit=event=>{event.preventDefault();send('ADD_GAME',{players:[...document.querySelectorAll('input[name=manualPlayer]:checked')].map(n=>n.value)});};
$('playerForm').onsubmit=event=>{event.preventDefault();send('UPSERT_PLAYER',{player:{id:$('editId').value||crypto.randomUUID(),name:$('editName').value.trim(),grade:$('editGrade').value,gender:$('editGender').value}});};
$('newPlayer').onclick=()=>{$('playerForm').reset();$('editId').value='';};$('playerSearch').oninput=()=>{if(state)drawRoster(state.status==='ended');};
$('roleForm').onsubmit=async event=>{event.preventDefault();try{actor=await transport.login($('demoRole').value,$('demoPlayer').value);$('demoDetails').open=false;draw();}catch(e){message(e.message,true);}};
$('resetForm').onsubmit=async event=>{event.preventDefault();if(!confirm('가상 운동 기록만 새로 만듭니다. 계속할까요?'))return;try{acceptState(await transport.reset(Number($('demoCourts').value),Number($('demoSize').value)));message('가상 운동을 새로 만들었습니다.');}catch(e){message(e.message,true);}};
function connection(value){actor=transport.getActor();drawNavigation();online=value;$('connection').textContent=value?'실시간 연결':'연결 확인 중 · 조작이 잠겼습니다.';$('connection').classList.toggle('network-down',!value);if(!value){previousGame=null;$('personalNotice').textContent='';}draw();}
function restartWatch(){stopWatch();const generation=++watchGeneration;stopWatch=transport.watch(next=>{if(generation===watchGeneration)acceptState(next);},value=>{if(generation===watchGeneration)connection(value);});}
window.addEventListener('offline',()=>{stopWatch();watchGeneration++;connection(false);});
window.addEventListener('online',()=>{connection(false);restartWatch();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){connection(false);restartWatch();}});
window.addEventListener('pagehide',()=>{stopWatch();watchGeneration++;});
window.addEventListener('pageshow',event=>{if(event.persisted)restartWatch();});
try{
 acceptState(await transport.getState());
 const params=new URLSearchParams(location.search);
 if(!transport.production && params.get('screen')==='participant' && state?.players.some(p=>p.id===params.get('player')))actor=await transport.login('participant',params.get('player'));
 else if(!actor)actor=await transport.login('admin');
 draw();restartWatch();
 if(pending)message('처리를 확인하지 못한 이전 요청이 있습니다. 이전 요청 다시 확인을 눌러주세요.',true);
}catch(error){message(error.message+' 클럽 홈에서 로그인과 오늘 운동을 확인해주세요.',true);}
 drawNavigation();

function drawNavigation(){
 const nav=$('clubNavigation');nav.replaceChildren();
 for(const [file,label,screen]of [['index.html','클럽 홈'],['register.html','선수 등록'],['automation/index.html','참가자 화면','participant']]){
  if(file==='register.html'&&!admin())continue;
  const a=el('a',label),u=new URL('../'+file,import.meta.url);u.searchParams.set('club',transport.clubId);if(screen)u.searchParams.set('screen',screen);a.href=u.href;nav.append(a);
 }
 if(skipFinishConfirmation()){const reset=el('button','경기 종료 확인 다시 켜기');reset.onclick=()=>{try{localStorage.removeItem(finishConfirmKey);}catch{}drawNavigation();message('다음 경기부터 종료 확인창을 표시합니다.');};nav.append(reset);}
}
function drawUndo(){const undo=state?.undoFinish;$('undoFinish').hidden=!admin()||!undo||Date.now()>undo.expiresAt;$('undoFinish').disabled=busy||!!pending||!online;}
function drawCountOptions(){
 const select=$('countPlayer'),selected=select.value;
 for(const n of $('countCorrectionForm').elements)n.disabled=busy||!!pending||!online;
 if(select.matches(':focus')||$('countCorrectionForm').contains(document.activeElement))return;
 select.replaceChildren();for(const p of state.players){const option=el('option',`${p.name} · ${p.gamesPlayed}경기`);option.value=p.id;select.append(option);}if(state.players.some(p=>p.id===selected))select.value=selected;
 const p=state.players.find(p=>p.id===select.value);$('correctCount').value=p?.gamesPlayed||0;
 for(const n of $('countCorrectionForm').elements)n.disabled=busy||!!pending||!online;
}
$('countPlayer').onchange=()=>{$('correctCount').value=state.players.find(p=>p.id===$('countPlayer').value)?.gamesPlayed||0;};
$('countCorrectionForm').onsubmit=async event=>{event.preventDefault();await send('ADJUST_COUNT',{playerId:$('countPlayer').value,count:Number($('correctCount').value),reason:$('countReason').value.trim()});};
let undoGameId=null;
$('undoFinish').onclick=()=>{undoGameId=state.undoFinish?.gameId;$('undoDialog').showModal();};
$('undoForm').onsubmit=event=>{if(event.submitter?.value==='restore'){event.preventDefault();$('undoDialog').close();send('UNDO_FINISH',{gameId:undoGameId});}};
setInterval(()=>{if(state)drawUndo();},5000);

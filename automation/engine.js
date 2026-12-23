(function(root){
 'use strict';
 const Matching=typeof module==='object'?require('./matching.js'):root.BadmintonMatching;
 const clone=x=>JSON.parse(JSON.stringify(x));
 class OperationError extends Error{constructor(code,message){super(message);this.code=code;}}
 const fail=(code,message)=>{throw new OperationError(code,message);};
 const check=(ok,message)=>{if(!ok)fail('invalid-argument',message);};
 const isAdmin=a=>a?.role==='admin';
 const requireAdmin=a=>{if(!isAdmin(a))fail('permission-denied','관리자만 사용할 수 있습니다.');};
 const currentGames=s=>s.courts.filter(c=>c.game).map(c=>c.game);
 const playingIds=s=>new Set(currentGames(s).flatMap(g=>g.players));
 const queuedIds=s=>new Set(s.queue.flatMap(g=>g.players));
 const byId=(s,id)=>s.players.find(p=>p.id===id);
 const available=p=>p && p.present && !p.rest && !p.restAfterGame && !p.leaveAfterGame;
 const eligible=p=>available(p)&&Matching.grades.includes(p.grade);
 function rng(seed){let n=2166136261;for(const c of String(seed)){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}return()=>{n+=0x6D2B79F5;let t=Math.imul(n^(n>>>15),1|n);t^=t+Math.imul(t^(t>>>7),61|t);return((t^(t>>>14))>>>0)/4294967296;};}
 function profile(p,now){
  check(p && typeof p.id==='string' && p.id.length>0 && p.id.length<=100,'선수 ID가 올바르지 않습니다.');
  check(typeof p.name==='string' && p.name.trim().length>0 && p.name.trim().length<=40,'이름은 1~40자로 입력해주세요.');
  check(p.grade==='' || p.grade===undefined || Matching.grades.includes(p.grade),'급수를 확인해주세요.');
  check(p.gender==='' || p.gender===undefined || ['남','여'].includes(p.gender),'성별을 확인해주세요.');
  return {id:p.id,name:p.name.trim(),grade:p.grade || '',gender:p.gender || '',gamesPlayed:Math.max(0,Number.isInteger(p.gamesPlayed)?p.gamesPlayed:0),present:p.present!==false,rest:!!p.rest,restAfterGame:false,leaveAfterGame:false,waitingSince:now,lastPlayedAt:null};
 }
 function create(input,now=Date.now()){
  check(input && typeof input.sessionId==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(input.sessionId),'운동 ID를 확인해주세요.');
  check(Number.isInteger(input.courtCount)&&input.courtCount>=1&&input.courtCount<=10,'코트 수는 1~10개입니다.');
  check(Array.isArray(input.players)&&input.players.length<=500,'참가자는 최대 500명입니다.');
  const players=input.players.map(p=>profile(p,now));check(new Set(players.map(p=>p.id)).size===players.length,'선수 ID가 중복됩니다.');
  return {schema:1,sessionId:input.sessionId,name:String(input.name || '시험 운동').slice(0,60),date:String(input.date || '').slice(0,10),status:'open',auto:false,revision:1,nextGame:1,conditions:{gradeGap:0,type:'any'},players,courts:Array.from({length:input.courtCount},(_,i)=>({no:i+1,active:true,game:null})),queue:[],history:[],audit:[],notice:'자동 운영 시작 또는 다음 경기 준비를 눌러주세요.',updatedAt:now};
 }
 function record(s,entry){s.audit.push(entry);s.audit=s.audit.slice(-100);}
 function archiveGame(s,g,status,now,actor){s.history.push({...g,status,endedAt:now,endedBy:actor?.uid || 'system'});s.history=s.history.slice(-100);}
 function ready(s,g,courtNo){
  if(g.pinnedCourt!==null && g.pinnedCourt!==courtNo)return false;
  const busy=playingIds(s);return g.players.every(id=>available(byId(s,id))&&!busy.has(id));
 }
 function nextGame(s,ids,now,source='auto',pinnedCourt=null){return {id:`${s.sessionId}-g${s.nextGame++}`,players:ids,status:'queued',source,pinnedCourt,createdAt:now,startedAt:null,courtNo:null,conditions:clone(s.conditions)};}
 function fillQueue(s,now){
  const capacity=s.courts.filter(c=>c.active).length, room=capacity-s.queue.length;
  if(room<=0)return;
  const reserved=queuedIds(s),busy=playingIds(s);
  const pool=s.players.filter(p=>eligible(p)&&!reserved.has(p.id));
  const waiting=[...pool].sort((a,b)=>a.waitingSince-b.waitingSince||a.id.localeCompare(b.id));
  const order=new Map(waiting.map((p,i)=>[p.id,i]));
  const ranked=pool.map(p=>({...p,gamesPlayed:p.gamesPlayed+(busy.has(p.id)?1:0)+(order.get(p.id)/(pool.length+1))*.1}));
  const groups=Matching.plan(ranked,room,{...s.conditions,random:rng(`${s.sessionId}:${s.nextGame}:${s.revision}`)});
  for(const group of groups)s.queue.push(nextGame(s,group.map(p=>p.id),now));
 }
 function start(s,g,court,now){g.status='playing';g.startedAt=now;g.courtNo=court.no;court.game=g;s.queue.splice(s.queue.indexOf(g),1);}
 function maintenance(s,now,{prepare=false}={}){
  if(s.status!=='open'){describe(s);return;}
  if(!s.auto){if(prepare)fillQueue(s,now);describe(s);return;}
  // At most ten starts per command; only empty courts are filled.
  fillQueue(s,now);
  for(const court of s.courts.filter(c=>c.active&&!c.game)){
   const game=s.queue.find(g=>ready(s,g,court.no));
   if(game)start(s,game,court,now);
  }
  fillQueue(s,now);describe(s);
 }
 function describe(s){
  const missing=s.players.filter(p=>available(p)&&!p.grade).length;
  const missingGender=s.players.filter(p=>eligible(p)&&s.conditions.type!=='any'&&!p.gender).length;
  const blocked=s.queue.filter(g=>!s.courts.some(c=>c.active&&ready(s,g,c.no))).length;
  const readyWaiting=s.queue.length-blocked;
  s.notice=s.status==='ended'?'오늘 운동이 종료되었습니다.':`${s.auto?'자동 운영 중':'자동 운영 일시정지'} · 진행 ${currentGames(s).length}경기 · 다음 ${s.queue.length}경기${readyWaiting?' · 출전 준비 완료 '+readyWaiting+'경기':''}${blocked?' · 선수 경기 종료/복귀 대기 '+blocked+'경기':''}${missing?' · 급수 미지정 '+missing+'명':''}${missingGender?' · 성별 미지정 '+missingGender+'명':''}`;
 }
 function removeQueuedPlayer(s,id,now,actor){
  const removed=s.queue.filter(g=>g.players.includes(id));
  for(const game of removed)archiveGame(s,game,'cancelled',now,actor);
  s.queue=s.queue.filter(g=>!g.players.includes(id));
 }
 function finish(s,g,court,now,actor,count=true){
  for(const id of g.players){const p=byId(s,id);if(count)p.gamesPlayed++;p.lastPlayedAt=now;p.waitingSince=now;if(p.restAfterGame){p.rest=true;p.restAfterGame=false;}if(p.leaveAfterGame){p.present=false;p.leaveAfterGame=false;}}
  archiveGame(s,g,count?'completed':'cancelled',now,actor);court.game=null;
 }
 function authorizeFinish(actor,g){if(!isAdmin(actor)&&!(actor?.role==='participant'&&actor.playerId&&g.players.includes(actor.playerId)))fail('permission-denied','본인이 출전한 경기만 종료할 수 있습니다.');}
 function invariant(s){
  check(s.courts.length>=1&&s.courts.length<=10,'코트 수 오류');
  check(s.players.length<=500&&new Set(s.players.map(p=>p.id)).size===s.players.length,'선수 명단 오류');
  const current=new Set(),future=new Set(),games=new Set();
  for(const g of [...currentGames(s),...s.queue]){
   check(g.players.length===4&&new Set(g.players).size===4,'복식 경기는 서로 다른 네 명이어야 합니다.');
   check(!games.has(g.id),'경기 ID 중복');games.add(g.id);
   for(const id of g.players){const p=byId(s,id);check(p && p.present&&!p.rest,'참석/휴식 상태 오류');const set=g.status==='playing'?current:future;check(!set.has(id),'동일 단계 중복 배정');set.add(id);}
  }
  for(const c of s.courts)check(c.active||!c.game,'비활성 코트에 진행 경기 존재');
  for(const p of s.players)check(Number.isInteger(p.gamesPlayed)&&p.gamesPlayed>=0,'경기 횟수 오류');
  check(s.queue.length<=s.courts.filter(c=>c.active).length,'다음 경기 대기열 초과');
  if(s.status==='ended')check(!s.auto&&current.size===0,'종료 상태 오류');
  return true;
 }
 function apply(original,command,actor,now=Date.now()){
  check(original && command && typeof command.type==='string','요청을 확인해주세요.');
  if(!actor?.uid)fail('unauthenticated','로그인이 필요합니다.');
  if(command.sessionId!==original.sessionId)fail('failed-precondition','운동이 바뀌었습니다. 새로고침해주세요.');
  if(command.type!=='FINISH')requireAdmin(actor);
  if(command.type==='FINISH'){
   const old=original.history.find(g=>g.id===command.gameId&&g.status==='completed');
   if(old){authorizeFinish(actor,old);return {state:original,changed:false,result:'already-finished'};}
  }
  if(command.type!=='FINISH' && command.expectedRevision!==original.revision)fail('aborted','다른 기기에서 변경했습니다. 최신 화면에서 다시 시도해주세요.');
  if(original.status==='ended' && !(['REOPEN','WORKOUT_META','RESIZE_COURTS','ADJUST_COUNT'].includes(command.type)||command.type==='SYNC_ROSTER'&&command.profilesOnly===true))fail('failed-precondition','종료된 운동입니다.');
  const s=clone(original);let result='ok';
  if(!['FINISH','PAUSE','UNDO_FINISH'].includes(command.type))delete s.finishUndo;
  switch(command.type){
   case 'AUTO_ON':s.auto=true;break;
   case 'PAUSE':s.auto=false;break;
   case 'PREPARE':maintenance(s,now,{prepare:true});break;
   case 'TICK':break;
   case 'FINISH':{
    const court=s.courts.find(c=>c.game?.id===command.gameId);
    if(!court)fail('failed-precondition','현재 진행 중인 경기가 아닙니다. 화면을 갱신해주세요.');
    authorizeFinish(actor,court.game);
    const before=clone(original);delete before.finishUndo;
    s.finishUndo={gameId:court.game.id,at:now,expiresAt:now+120000,before};
    finish(s,court.game,court,now,actor);break;
   }
   case 'UNDO_FINISH':{
    const undo=original.finishUndo;
    check(undo&&undo.before&&undo.gameId===command.gameId&&undo.guardRevision===original.revision&&now<=undo.expiresAt,'이 종료는 복구할 수 없습니다. 이후 작업이 있거나 2분이 지났습니다. 경기 횟수 정정을 이용해주세요.');
    const completed=original.history.find(g=>g.id===undo.gameId&&g.status==='completed');
    check(completed,'종료 기록을 찾을 수 없습니다.');
    const audit=clone(original.audit),revision=original.revision,counter=original.nextGame;
    Object.assign(s,clone(undo.before));delete s.finishUndo;s.audit=audit;s.revision=revision;s.nextGame=Math.max(counter,s.nextGame);s.auto=false;
    const replacements={};for(const g of [...currentGames(s),...s.queue]){const old=g.id;g.id=`${s.sessionId}-g${s.nextGame++}`;replacements[old]=g.id;}
    s.history.push({...clone(completed),status:'reverted',reversedAt:now,reopenedAs:replacements[undo.gameId]});s.history=s.history.slice(-100);
    record(s,{type:'finish-restored',gameId:undo.gameId,replacements,at:now,uid:actor.uid});result='finish-restored';break;
   }
   case 'WORKOUT_META':{
    check(typeof command.name==='string'&&command.name.trim().length>0&&command.name.trim().length<=60,'운동 이름을 확인해주세요.');
    check(typeof command.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(command.date),'운동 날짜를 확인해주세요.');
    s.name=command.name.trim();s.date=command.date;break;
   }
   case 'CONFIG':{
    check(!s.auto,'설정 변경 전 자동 운영을 일시정지해주세요.');
    check([0,1].includes(command.gradeGap)&&['any','men','women','mixed'].includes(command.matchType),'배정 조건을 확인해주세요.');
    s.conditions={gradeGap:command.gradeGap,type:command.matchType};
    if(command.clearQueue){for(const g of s.queue)archiveGame(s,g,'cancelled',now,actor);s.queue=[];}break;
   }
   case 'REST_GROUP':{
    check(Array.isArray(command.players)&&command.players.length>0&&command.players.length<=500&&new Set(command.players).size===command.players.length&&typeof command.value==='boolean','선수 선택을 확인해주세요.');
    check(command.players.every(id=>byId(s,id)?.present),'참석 중인 선수를 선택해주세요.');const busy=playingIds(s);
    for(const id of command.players){const p=byId(s,id);if(busy.has(id))p.restAfterGame=command.value;else p.rest=command.value;if(!command.value)p.waitingSince=now;if(command.value)removeQueuedPlayer(s,id,now,actor);}break;
   }
   case 'REST':case 'PRESENT':{
    const p=byId(s,command.playerId);check(p,'선수를 찾을 수 없습니다.');check(typeof command.value==='boolean','선수 상태를 확인해주세요.');
    const busy=playingIds(s).has(p.id);
    if(command.type==='REST'){if(busy)p.restAfterGame=command.value;else p.rest=command.value;if(!command.value)p.waitingSince=now;}
    else{if(busy)p.leaveAfterGame=!command.value;else p.present=command.value;if(command.value)p.waitingSince=now;}
    if(command.type==='REST'&&command.value || command.type==='PRESENT'&&!command.value)removeQueuedPlayer(s,p.id,now,actor);break;
   }
   case 'UPSERT_PLAYER':{
    const fresh=profile(command.player,now),p=byId(s,fresh.id);
    if(p){if(p.grade!==fresh.grade||p.gender!==fresh.gender)removeQueuedPlayer(s,p.id,now,actor);Object.assign(p,{name:fresh.name,grade:fresh.grade,gender:fresh.gender});}
    else{check(s.players.length<500,'참가자는 최대 500명입니다.');s.players.push(fresh);}break;
   }
   case 'SYNC_ROSTER':{
    check(Array.isArray(command.players)&&command.players.length<=500,'참석 명단을 확인해주세요.');
    for(const input of command.players){const fresh=profile(input,now),p=byId(s,fresh.id);if(command.profilesOnly&&!p)continue;if(p){if(p.grade!==fresh.grade||p.gender!==fresh.gender)removeQueuedPlayer(s,p.id,now,actor);Object.assign(p,{name:fresh.name,grade:fresh.grade,gender:fresh.gender});}else{check(s.players.length<500,'참가자는 최대 500명입니다.');s.players.push(fresh);}}
    if(command.authoritative){
     const incoming=new Set(command.players.map(p=>p.id)),busy=playingIds(s);
     for(const p of s.players){
      if(incoming.has(p.id)){if(!p.present||p.leaveAfterGame){p.present=true;p.leaveAfterGame=false;p.waitingSince=now;}}
      else if(p.present){removeQueuedPlayer(s,p.id,now,actor);if(busy.has(p.id))p.leaveAfterGame=true;else p.present=false;}
     }
    }
    if(Number.isInteger(command.sourceRevision))s.lastRosterRevision=command.sourceRevision;
    break;
   }
   case 'ADD_GAME':{
    check(Array.isArray(command.players)&&command.players.length===4&&new Set(command.players).size===4,'서로 다른 선수 네 명을 선택해주세요.');
    const reserved=queuedIds(s);check(command.players.every(id=>available(byId(s,id))&&!reserved.has(id)),'이미 다음 경기에 있거나 참석 가능한 상태가 아닌 선수입니다.');
    check(s.queue.length<s.courts.filter(c=>c.active).length,'다음 경기 대기열이 가득 찼습니다.');
    s.queue.push(nextGame(s,command.players,now,'manual'));break;
   }
   case 'MOVE_GAME':{
    check(!s.auto,'순서 변경 전 자동 운영을 일시정지해주세요.');
    const i=s.queue.findIndex(g=>g.id===command.gameId);check(i>=0,'대기 경기를 찾을 수 없습니다.');
    check(Number.isInteger(command.index)&&command.index>=0&&command.index<s.queue.length,'대기 순서를 확인해주세요.');
    const [g]=s.queue.splice(i,1);s.queue.splice(command.index,0,g);break;
   }
   case 'PIN_GAME':{
    const g=s.queue.find(g=>g.id===command.gameId);check(g,'대기 경기를 찾을 수 없습니다.');
    check(command.courtNo===null || s.courts.some(c=>c.no===command.courtNo&&c.active),'활성 코트를 선택해주세요.');g.pinnedCourt=command.courtNo;break;
   }
   case 'CANCEL_GAME':{
    check(!s.auto,'대기 경기 취소 전 자동 운영을 일시정지해주세요.');const g=s.queue.find(g=>g.id===command.gameId);check(g,'대기 경기를 찾을 수 없습니다.');archiveGame(s,g,'cancelled',now,actor);s.queue=s.queue.filter(x=>x.id!==g.id);break;
   }
   case 'START_GAME':{
    const court=s.courts.find(c=>c.no===command.courtNo),g=s.queue.find(g=>g.id===command.gameId);
    check(court&&court.active&&!court.game,'비어 있는 활성 코트를 선택해주세요.');check(g&&ready(s,g,court.no),'이 경기의 네 선수가 모두 준비되지 않았거나 지정 코트가 다릅니다.');start(s,g,court,now);break;
   }
   case 'RESIZE_COURTS':{
    check(Number.isInteger(command.count)&&command.count>=1&&command.count<=10,'코트 수는 1~10개입니다.');
    check(!s.courts.some(c=>c.no>command.count&&c.game),'줄이려는 코트의 경기를 먼저 종료해주세요.');
    s.auto=false;s.courts=s.courts.filter(c=>c.no<=command.count);
    while(s.courts.length<command.count)s.courts.push({no:s.courts.length+1,active:true,game:null});
    for(const g of s.queue)if(g.pinnedCourt>command.count)g.pinnedCourt=null;
    while(s.queue.length>s.courts.filter(c=>c.active).length)archiveGame(s,s.queue.pop(),'cancelled',now,actor);
    break;
   }
   case 'COURT_ACTIVE':{
    const court=s.courts.find(c=>c.no===command.courtNo);check(court&&typeof command.value==='boolean','코트를 확인해주세요.');check(command.value||!court.game,'경기 중인 코트는 비활성화할 수 없습니다.');court.active=command.value;
    for(const g of s.queue)if(!command.value&&g.pinnedCourt===court.no)g.pinnedCourt=null;
    while(s.queue.length>s.courts.filter(c=>c.active).length)archiveGame(s,s.queue.pop(),'cancelled',now,actor);break;
   }
   case 'ADJUST_COUNT':{
    const p=byId(s,command.playerId);check(p&&Number.isInteger(command.count)&&command.count>=0&&command.count<=10000&&typeof command.reason==='string'&&command.reason.trim().length>=2,'선수·경기 횟수·정정 사유를 확인해주세요.');
    record(s,{type:'count-correction',playerId:p.id,before:p.gamesPlayed,after:command.count,reason:command.reason.slice(0,120),at:now,uid:actor.uid});p.gamesPlayed=command.count;break;
   }
   case 'END_SESSION':{
    check(typeof command.countCurrent==='boolean','마지막 경기 집계 여부를 선택해주세요.');
    s.auto=false;for(const c of s.courts)if(c.game)finish(s,c.game,c,now,actor,command.countCurrent);s.status='ended';s.endedAt=now;break;
   }
   case 'REOPEN':check(s.status==='ended','이미 진행 중인 운동입니다.');s.status='open';s.auto=false;s.queue=[];s.endedAt=null;break;
   default:fail('invalid-argument','지원하지 않는 작업입니다.');
  }
  maintenance(s,now);invariant(s);
  if(JSON.stringify(s)===JSON.stringify(original))return {state:original,changed:false,result};
  s.revision++;s.updatedAt=now;if(s.finishUndo)s.finishUndo.guardRevision=s.revision;record(s,{type:command.type,at:now,uid:actor.uid,gameId:command.gameId || null});
  return {state:s,changed:true,result};
 }
 function publicState(state){const s=clone(state);delete s.audit;delete s.finishUndo;if(state.finishUndo)s.undoFinish={gameId:state.finishUndo.gameId,expiresAt:state.finishUndo.expiresAt};for(const g of s.history)delete g.endedBy;return s;}
 function diagnostics(s){
  const busy=playingIds(s);return s.queue.map((g,index)=>({id:g.id,position:index+1,ready:g.players.every(id=>available(byId(s,id))&&!busy.has(id)),busy:g.players.filter(id=>busy.has(id)).length,pinnedCourt:g.pinnedCourt}));
 }
 function legacyRoster(state,members=[]){
  const people=new Map();for(const p of state.players || []){const id=p.originalPlayerId || p.id;check(id,'기존 선수 ID가 없어 안전하게 옮길 수 없습니다.');if(!people.has(id)||!p.isPlaceholder)people.set(id,{...p,id,name:p.isPlaceholder?p.originalPlayer || p.name:p.name,rest:p.assignedTo==='rest' || !!p.rest});}
  const alias=new Map(),used=new Set();
  for(const [oldId,p]of people){
   let id=oldId;
   if(!members.some(m=>m.id===id)){
    const matching=members.filter(m=>m.id&&m.name===p.name),unique=[...people.values()].filter(q=>q.name===p.name).length===1;
    if(matching.length===1&&unique)id=matching[0].id;
   }
   check(!used.has(id),'기존 회원 연결이 중복됩니다. 관리자가 회원 ID를 확인해야 합니다.');used.add(id);alias.set(oldId,id);
  }
  return {players:[...people].map(([oldId,p])=>({...p,id:alias.get(oldId)})),resolve:p=>alias.get(p.originalPlayerId || p.id)};
 }
 function fromLegacy(workout,state,now=Date.now(),members=[]){
  const roster=legacyRoster(state,members);
  const s=create({sessionId:workout.id,name:workout.name,date:workout.date,courtCount:state.courtCount || workout.courtCount || 4,players:roster.players},now);
  for(const c of s.courts){c.active=state.activeCourts?.[c.no]!==false;
   for(const phase of ['current','next']){
    const group=(state.players || []).filter(p=>new RegExp(`^${phase}Court${c.no}[AB]$`).test(p.assignedTo || '')).sort((a,b)=>String(a.assignedTo).localeCompare(String(b.assignedTo)) || (a.assignedOrder || 0)-(b.assignedOrder || 0));
    if(!group.length)continue;check(group.length===4,'기존 배정에 4명이 채워지지 않은 코트가 있습니다. 기존 화면에서 확인해주세요.');
    const g=nextGame(s,group.map(roster.resolve),now,'import');
    if(phase==='current'){g.status='playing';g.startedAt=now;g.courtNo=c.no;c.game=g;}else s.queue.push(g);
   }
  }
  invariant(s);describe(s);return s;
 }
 const api={create,apply,invariant,publicState,diagnostics,fromLegacy,legacyRoster,OperationError,ready,currentGames,playingIds,queuedIds};
 if(typeof module==='object')module.exports=api;else root.AutomationEngine=api;
})(globalThis);

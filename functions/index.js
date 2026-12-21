'use strict';
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {onDocumentWritten}=require('firebase-functions/v2/firestore');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const Engine=require('./engine.js'),{createService}=require('./service.cjs');
initializeApp();const db=getFirestore();
const {legacyState}=require('./legacy.js');
const options={region:'asia-northeast3',maxInstances:3,concurrency:20,timeoutSeconds:30,memory:'256MiB'};
function trial(clubId){if(typeof clubId!=='string'||!/^[a-z0-9][a-z0-9-]{1,39}$/.test(clubId))throw new HttpsError('permission-denied','클럽 주소를 확인해주세요.');}
function error(e){if(e instanceof HttpsError)return e;if(e instanceof Engine.OperationError)return new HttpsError(e.code,e.message);console.error('Automation operation failed',e.code || 'unknown');return new HttpsError('unavailable','저장 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인해주세요.');}
function repository(){return {transaction:work=>db.runTransaction(async native=>{
 const writes=[],states=new Map();
 const paths=club=>({engine:db.doc(`clubs/${club}/automation/current`),view:db.doc(`clubs/${club}/automationView/current`),workout:db.doc(`clubs/${club}/workouts/current`)});
 const response=await work({
  getState:async club=>{const snap=await native.get(paths(club).engine),state=snap.exists?snap.data():null;states.set(club,state);return state;},
  actor:async(club,uid)=>{const role=await native.get(db.doc(`clubs/${club}/admins/${uid}`));if(role.exists&&role.data().role==='admin')return {role:'admin'};const link=await native.get(db.doc(`clubs/${club}/participantLinks/${uid}`));return link.exists&&typeof link.data().memberId==='string'?{role:'participant',playerId:link.data().memberId}:{role:'viewer'};},
  receipt:async(club,key)=>{const snap=await native.get(db.doc(`clubs/${club}/automationReceipts/${key}`));return snap.exists?snap.data():null;},
  saveState:async(club,state)=>writes.push({kind:'state',club,state}),
  saveReceipt:async(club,key,value)=>writes.push({kind:'receipt',ref:db.doc(`clubs/${club}/automationReceipts/${key}`),value:{...value,expiresAt:new Date(value.at+30*24*3600000)}})
 });
 // All reads precede all writes, including workout closure and history records.
 const workoutUpdates=[];
 for(const w of writes.filter(w=>w.kind==='state')){
  const old=states.get(w.club),p=paths(w.club);
  const [liveWorkout,legacyMatch]=await Promise.all([native.get(p.workout),native.get(db.doc(`clubs/${w.club}/matches/current`))]);
  if(!liveWorkout.exists||liveWorkout.data().id!==w.state.sessionId)throw new HttpsError('failed-precondition','운동이 바뀌었습니다. 새로고침해주세요.');
  w.legacyRevision=(legacyMatch.exists?legacyMatch.data().revision:0)+1;w.state.lastRosterRevision=w.legacyRevision;
  if(old?.status!==w.state.status){
   const workout=await native.get(p.workout);
   if(workout.exists&&workout.data().id===w.state.sessionId)workoutUpdates.push({ref:p.workout,data:{ended:w.state.status==='ended',endedAt:w.state.status==='ended'?new Date(w.state.updatedAt).toISOString():null,registrationOpen:false,revision:workout.data().revision+1,updatedAt:FieldValue.serverTimestamp()}});
  }
 }
 for(const w of writes){
  if(w.kind==='receipt'){native.create(w.ref,w.value);continue;}
  const p=paths(w.club);native.set(db.doc(`clubs/${w.club}/matches/current`),{...legacyState(w.state),revision:w.legacyRevision,savedAt:new Date(w.state.updatedAt).toISOString(),updatedAt:FieldValue.serverTimestamp()});native.set(p.engine,w.state);native.set(p.view,Engine.publicState(w.state));
  const old=states.get(w.club);
  if(old?.status!=='ended'&&w.state.status==='ended')native.create(db.doc(`clubs/${w.club}/automationHistory/${w.state.sessionId}-${w.state.revision}`),{state:w.state,archivedAt:FieldValue.serverTimestamp()});
 }
 for(const u of workoutUpdates)native.update(u.ref,u.data);
 return response;
 },{maxAttempts:10})};}
const service=createService(repository());
exports.automationCommand=onCall(options,async request=>{
 try{trial(request.data?.clubId);if(!request.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');return await service.command(request.data,{uid:request.auth.uid});}catch(e){throw error(e);}
});
exports.initializeAutomation=onCall(options,async request=>{
 try{
  const input=request.data || {};trial(input.clubId);if(!request.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
  const now=Date.now();
  return await db.runTransaction(async tx=>{
   const base=`clubs/${input.clubId}`;
   const [admin,existing,workout,match,members]=await Promise.all([tx.get(db.doc(`${base}/admins/${request.auth.uid}`)),tx.get(db.doc(`${base}/automation/current`)),tx.get(db.doc(`${base}/workouts/current`)),tx.get(db.doc(`${base}/matches/current`)),tx.get(db.doc(`${base}/private/members`))]);
   if(!admin.exists||admin.data().role!=='admin')throw new HttpsError('permission-denied','클럽 관리자만 시작할 수 있습니다.');
   if(!workout.exists||!match.exists)throw new HttpsError('failed-precondition','클럽 홈에서 오늘 운동을 먼저 열어주세요.');
   const w=workout.data(),m=match.data();
   if(existing.exists&&existing.data().sessionId===w.id){
    let state=existing.data();
    if(state.courts.length!==w.courtCount){
     state=Engine.apply(state,{type:'RESIZE_COURTS',count:w.courtCount,sessionId:state.sessionId,expectedRevision:state.revision},{role:'admin',uid:request.auth.uid},now).state;
     tx.set(db.doc(`${base}/automation/current`),state);tx.set(db.doc(`${base}/automationView/current`),Engine.publicState(state));
    }
    return {state:Engine.publicState(state)};
   }
   const state=Engine.fromLegacy(w,m,now,members.exists?members.data().members:[]);
   state.lastRosterRevision=m.revision || 0;
   if(w.ended){state.status='ended';state.auto=false;state.courts.forEach(c=>c.game=null);state.queue=[];state.notice='오늘 운동이 종료되었습니다.';}
   if(existing.exists)tx.set(db.doc(`${base}/automationHistory/transition-${existing.data().sessionId}-${existing.data().revision}`),{state:existing.data(),archivedAt:FieldValue.serverTimestamp()});
   tx.create(db.doc(`${base}/automationBackups/${w.id}`),{workout:w,state:m,members:members.exists?members.data():null,archivedAt:FieldValue.serverTimestamp()});
   tx.set(db.doc(`${base}/automation/current`),state);tx.set(db.doc(`${base}/automationView/current`),Engine.publicState(state));
   return {state:Engine.publicState(state)};
  });
 }catch(e){throw error(e);}
});

// Existing administrator approvals/manual registrations write matches/current.
// Add/profile-sync those approved attendees without importing old assignments,
// undoing rest/leave choices, or resetting any automation game counters.
exports.syncAutomationRoster=onDocumentWritten({document:'clubs/{club}/matches/current',region:'asia-northeast3',maxInstances:3,retry:true},async event=>{
 const club=event.params.club;if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(club))return;
 const now=Date.now();
 await db.runTransaction(async tx=>{
  const base=`clubs/${club}`,[engine,match,workout,members]=await Promise.all([tx.get(db.doc(`${base}/automation/current`)),tx.get(db.doc(`${base}/matches/current`)),tx.get(db.doc(`${base}/workouts/current`)),tx.get(db.doc(`${base}/private/members`))]);
  if(!engine.exists||!match.exists||!workout.exists)return;
  const state=engine.data(),source=match.data();
  if(state.status!=='open'||workout.data().id!==state.sessionId||(source.revision || 0)<=(state.lastRosterRevision || 0))return;
  const players=Engine.legacyRoster(source,members.exists?members.data().members:[]).players;
  const result=Engine.apply(state,{type:'SYNC_ROSTER',players,authoritative:true,sourceRevision:source.revision,sessionId:state.sessionId,expectedRevision:state.revision},{uid:'system-roster-sync',role:'admin'},now);
  if(result.changed){tx.set(db.doc(`${base}/automation/current`),result.state);tx.set(db.doc(`${base}/automationView/current`),Engine.publicState(result.state));}
 },{maxAttempts:10});
});

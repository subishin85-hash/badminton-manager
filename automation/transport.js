import api from '../api.js?v=20261221-auto';
import {getApp} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {getAuth} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-functions.js';
const app=getApp(),db=getFirestore(app),auth=getAuth(app),functions=getFunctions(app,'asia-northeast3');
const clubId=window.badmintonClub.id,screen=new URLSearchParams(location.search).get('screen');
const access=await api.getAccess();let actor;
if(access.admin && screen!=='participant' && screen!=='viewer')actor={uid:access.uid,role:'admin'};
else{const link=await api.prepareParticipant();actor=link?{uid:auth.currentUser.uid,role:'participant',playerId:link.memberId}:{uid:auth.currentUser.uid,role:'viewer'};if(screen==='viewer')actor.role='viewer';}
const stateRef=doc(db,'clubs',clubId,'automationView','current');
async function callable(name,data){try{return (await httpsCallable(functions,name)(data)).data;}catch(e){e.code=String(e.code || '').replace(/^functions\//,'');throw e;}}
const transport={clubId,supportsReset:false,production:true,getActor:()=>actor,
 async getState(){
  if(actor.role==='admin')return (await callable('initializeAutomation',{clubId})).state;
  const [snap,workout]=await Promise.all([getDocFromServer(stateRef),getDocFromServer(doc(db,'clubs',clubId,'workouts','current'))]);
  if(!snap.exists()||!workout.exists()||snap.data().sessionId!==workout.data().id)throw new Error('관리자가 오늘 운동의 코트 관리 화면을 먼저 열어주세요.');return snap.data();
 },
 command:envelope=>callable('automationCommand',{...envelope,clubId}),
 async login(){return actor;},
 async reset(){throw new Error('클럽 홈에서 오늘 운동을 열어주세요.');},
 watch(callback,connection){return onSnapshot(stateRef,{includeMetadataChanges:true},snap=>{if(snap.exists())callback(snap.data());connection(!snap.metadata.fromCache);},()=>connection(false));}
};
export default transport;

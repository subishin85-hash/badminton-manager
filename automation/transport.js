import api from '../api.js?v=20261222-fixes';
import {getApp} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-functions.js';
const app=getApp(),db=getFirestore(app),auth=getAuth(app),functions=getFunctions(app,'asia-northeast3');
const clubId=window.badmintonClub.id,screen=new URLSearchParams(location.search).get('screen');
let actor=null,ready=null;
function chooseActor(uid,isAdmin,link){return {uid,...(isAdmin&&screen!=='participant'&&screen!=='viewer'?{role:'admin'}:link&&screen!=='viewer'?{role:'participant',playerId:link.memberId}:{role:'viewer'})};}
async function ensureIdentity(){
 if(!ready)ready=(async()=>{const access=await api.getAccess();const link=await api.prepareParticipant();actor=chooseActor(auth.currentUser.uid,access.admin,link);})().catch(e=>{ready=null;throw e;});
 await ready;
}
const stateRef=doc(db,'clubs',clubId,'automationView','current'),workoutRef=doc(db,'clubs',clubId,'workouts','current');
async function callable(name,data){try{return (await httpsCallable(functions,name)(data)).data;}catch(e){e.code=String(e.code||'').replace(/^functions\//,'');throw e;}}
const transport={clubId,supportsReset:false,production:true,getActor:()=>actor,
 async getState(){
  await ensureIdentity();
  if(actor.role==='admin')return (await callable('initializeAutomation',{clubId})).state;
  const [snap,workout]=await Promise.all([getDocFromServer(stateRef),getDocFromServer(workoutRef)]);
  return snap.exists()&&workout.exists()&&snap.data().sessionId===workout.data().id?snap.data():null;
 },
 command:envelope=>callable('automationCommand',{...envelope,clubId}),
 async login(){await ensureIdentity();return actor;},
 async reset(){throw new Error('클럽 홈에서 오늘 운동을 열어주세요.');},
 watch(callback,connection){
  let stopped=false,epoch=0,state=null,workout=null,viewFresh=false,workoutFresh=false,roleFresh=false,linkFresh=false,role=false,link=null,uid=null;
  let roleStops=[];
  function publish(){
   if(stopped)return;
   if(state&&workout&&state.sessionId===workout.id)callback(state);else callback(null);
   connection(!!(viewFresh&&workoutFresh&&roleFresh&&linkFresh&&state&&workout&&state.sessionId===workout.id));
  }
  const onError=()=>{if(!stopped)connection(false);};
  const authStop=onAuthStateChanged(auth,user=>{
   if(stopped||user?.uid===uid)return;
   epoch++;const version=epoch;roleStops.forEach(stop=>stop());roleStops=[];uid=user?.uid||null;roleFresh=false;linkFresh=false;role=false;link=null;
   actor={uid,role:'viewer'};connection(false);
   if(!uid)return;
   roleStops.push(onSnapshot(doc(db,'clubs',clubId,'admins',uid),{includeMetadataChanges:true},snap=>{
    if(stopped||version!==epoch)return;role=snap.exists()&&snap.data().role==='admin';roleFresh=!snap.metadata.fromCache;actor=chooseActor(uid,role,link);publish();
   },onError));
   roleStops.push(onSnapshot(doc(db,'clubs',clubId,'participantLinks',uid),{includeMetadataChanges:true},snap=>{
    if(stopped||version!==epoch)return;link=snap.exists()?snap.data():null;linkFresh=!snap.metadata.fromCache;actor=chooseActor(uid,role,link);publish();
   },onError));
  });
  const viewStop=onSnapshot(stateRef,{includeMetadataChanges:true},snap=>{state=snap.exists()?snap.data():null;viewFresh=!snap.metadata.fromCache;publish();},onError);
  const workoutStop=onSnapshot(workoutRef,{includeMetadataChanges:true},snap=>{workout=snap.exists()?snap.data():null;workoutFresh=!snap.metadata.fromCache;publish();},onError);
  return()=>{stopped=true;epoch++;authStop();viewStop();workoutStop();roleStops.forEach(stop=>stop());};
 }
};
export default transport;

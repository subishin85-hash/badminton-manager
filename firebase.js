import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getFirestore, doc, getDocFromServer, onSnapshot, serverTimestamp, runTransaction, collection } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
const firebaseConfig = {
    apiKey: 'AIzaSyCwamdg7jeeo1s-I6M2qVe09syW3c4r-hs',
    authDomain: 'gangho-badminton-manager.firebaseapp.com',
    projectId: 'gangho-badminton-manager',
    storageBucket: 'gangho-badminton-manager.firebasestorage.app',
    messagingSenderId: '37341668037',
    appId: '1:37341668037:web:7ad9a2ad13c6feed0306ac',
    measurementId: 'G-X7EJGGXEYY'
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const club = window.badmintonClub;
const clubRef = doc(db, 'clubs', club.id);
const stateRef = doc(db, 'clubs', club.id, 'matches', 'current');
const workoutRef = doc(db, 'clubs', club.id, 'workouts', 'current');
let workoutRevision = null;
const membersRef = doc(db, 'clubs', club.id, 'private', 'members');
let access = null, stateRevision = null, membersRevision = null;
let stateSignature = null, membersSignature = null, pending = Promise.resolve(), blocked = false, lastError = null;
const clean = value => JSON.parse(JSON.stringify(value));
const signature = state => JSON.stringify({players:state.players || [],activeCourts:state.activeCourts || {},courtCount:BadmintonState.courtCount(state),call:state.call || null});
const inputError = message => Object.assign(new Error(message),{recoverable:true});
function status(message, error = false) { window.dispatchEvent(new CustomEvent('club-sync-status', {detail:{message,error}})); }
function requireAdmin() {
    if (blocked || !auth.currentUser || !access?.admin || access.uid !== auth.currentUser.uid) throw new Error('관리자 권한을 다시 확인해주세요.');
}
const authReady = new Promise(resolve => { const stop = onAuthStateChanged(auth, user => {stop();resolve(user);}); });
async function getAccess() {
    await authReady;
    const metadata = await getDocFromServer(clubRef);
    let admin = false;
    if (auth.currentUser && metadata.exists()) { const role=await getDocFromServer(doc(db,'clubs',club.id,'admins',auth.currentUser.uid)); admin=role.exists() && role.data().role==='admin'; }
    access = {user:auth.currentUser?.isAnonymous?null:auth.currentUser,uid:auth.currentUser?.uid,admin,metadata:metadata.exists()?metadata.data():null};
    return access;
}
async function loadAdminData() {
    requireAdmin();
    const result = await runTransaction(db, async tx => {
        const state = await tx.get(stateRef), members = await tx.get(membersRef);
        return {state:state.exists()?state.data():null,members:members.exists()?members.data():null};
    });
    stateRevision = result.state?.revision || 0;
    membersRevision = result.members?.revision || 0;
    if (result.state) result.state.players = BadmintonState.normalizePlayers(result.state.players);
    stateSignature = result.state ? signature(result.state) : null;
    membersSignature = JSON.stringify(result.members?.members || []);
    return {state:result.state,members:result.members?.members || []};
}
function enqueue(work) {
    const result = pending.then(async () => {
        requireAdmin();
        try {status('저장 중…');await work();status('실시간 저장 완료');}
        catch(error) {if(error.recoverable){status(error.message,true);throw error;}blocked=true;lastError=error;status(error.message==='CONFLICT'?'다른 기기에서 변경했습니다. 백업을 받은 뒤 새로고침해주세요.':'저장하지 못했습니다. 백업을 받은 뒤 연결·권한을 확인하고 새로고침해주세요.',true);throw error;}
    });
    pending = result.catch(()=>{});
    return result;
}
async function writeData(state, members) {
    if(stateRevision === null || membersRevision === null) throw new Error('먼저 서버 데이터를 불러와야 합니다.');
    const saveState = state && signature(state)!==stateSignature;
    const saveMembers = members && JSON.stringify(members)!==membersSignature;
    if(!saveState && !saveMembers)return;
    const expectedState=stateRevision,expectedMembers=membersRevision;
    await runTransaction(db, async tx => {
        const workout=saveState?await tx.get(workoutRef):null;
        if(workout?.exists() && workout.data().ended)throw inputError('오늘 운동이 종료되었습니다. 코트 관리에서 운동을 다시 열어주세요.');
        const currentState=saveState?await tx.get(stateRef):null;
        const currentMembers=saveMembers?await tx.get(membersRef):null;
        if(saveState && (currentState.exists()?currentState.data().revision:0)!==expectedState ||
           saveMembers && (currentMembers.exists()?currentMembers.data().revision:0)!==expectedMembers)throw new Error('CONFLICT');
        if(saveState)tx.set(stateRef,{players:state.players || [],activeCourts:state.activeCourts || {},courtCount:BadmintonState.courtCount(state),call:state.call || null,
            revision:expectedState+1,savedAt:new Date().toISOString(),updatedAt:serverTimestamp()});
        if(saveMembers)tx.set(membersRef,{members,revision:expectedMembers+1,updatedAt:serverTimestamp()});
    });
    if(saveState){stateRevision++;stateSignature=signature(state);}
    if(saveMembers){membersRevision++;membersSignature=JSON.stringify(members);}
}
function saveMatchStateToFirebase(state) {const snapshot=clean(state);return enqueue(()=>writeData(snapshot,null));}
function saveMembers(members) {const snapshot=clean(members);return enqueue(()=>writeData(null,snapshot));}
function localSnapshot() {
    const storage=club.storage;
    const selected=JSON.parse(storage.getItem('selectedPlayers') || '[]');
    const court=JSON.parse(storage.getItem('ganghoCourtState') || '[]');
    return {players:BadmintonState.normalizePlayers(BadmintonState.mergeParticipants(court,selected)),
        courtCount:Number(storage.getItem('courtCount') || 4),
        activeCourts:JSON.parse(storage.getItem('ganghoActiveCourts') || '{"1":true,"2":true,"3":true,"4":true}'),
        call:JSON.parse(storage.getItem('lastCourtCall') || 'null')};
}
function saveRegistration() {
    const state=localSnapshot(), members=JSON.parse(club.storage.getItem('ganghoMemberList') || '[]');
    return enqueue(()=>writeData(state,members));
}
async function flush() {await pending;if(blocked)throw lastError || new Error('저장을 완료하지 못했습니다.');}
async function initializeState(source) {
    requireAdmin();
    const data=await loadAdminData();
    if(data.state)throw new Error('이미 경기 데이터가 있습니다. 새로고침해주세요.');
    const state=source==='legacy' ? (await getDocFromServer(doc(db,'ganghoMatch','currentState'))).data() : localSnapshot();
    if(!state || !Array.isArray(state.players))throw new Error('가져올 경기 데이터가 없습니다.');
    if(source==='legacy' && club.id!=='gangho')throw new Error('강호클럽에서만 기존 데이터를 가져올 수 있습니다.');
    state.players=BadmintonState.normalizePlayers(state.players);
    const members=JSON.parse(club.storage.getItem('ganghoMemberList') || '[]');
    return enqueue(()=>{
        if (stateRevision !== 0) throw new Error('이미 경기 데이터가 있습니다. 새로고침해주세요.');
        return writeData(state,members);
    });
}
async function importLegacyMembers() {
    requireAdmin();
    if (club.id !== 'gangho') throw new Error('강호클럽에서만 기존 회원을 가져올 수 있습니다.');
    const backup = JSON.parse(club.storage.getItem('legacyBackup') || '{}');
    const legacy = JSON.parse(backup.ganghoMemberList || '[]');
    if (!legacy.length) throw new Error('이 기기에 보관된 기존 회원 명단이 없습니다. 회원 명단이 있는 기기에서 진행해주세요.');
    const data = await loadAdminData();
    const members = [...data.members];
    for (const member of legacy) {
        if (!members.some(existing => existing.name === member.name)) members.push({...member,type:'member',selected:false});
    }
    await saveMembers(members);
    return members.length;
}

async function getWorkout() {
    requireAdmin();
    const snapshot = await getDocFromServer(workoutRef);
    const workout = snapshot.exists() ? snapshot.data() : null;
    workoutRevision = workout?.revision || 0;
    return workout;
}
async function openWorkout(name, date, courtCount = 4, options = {}) {
    if(!Number.isInteger(courtCount)||courtCount<1||courtCount>10)throw inputError("코트 수는 1~10개로 선택해주세요.");
    requireAdmin();
    name = name.trim();
    if (!name || name.length > 60 || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)
        throw new Error('운동 이름과 올바른 날짜를 입력해주세요.');
    if (workoutRevision === null || stateRevision === null) throw new Error('새로고침 후 운동 정보를 확인해주세요.');
    const id = crypto.randomUUID(), archiveId = crypto.randomUUID();
    return enqueue(async () => {
        const expected = stateRevision, expectedWorkout = workoutRevision;
        const result = await runTransaction(db, async tx => {
            const current = await tx.get(workoutRef), match = await tx.get(stateRef);
            const previous = current.exists() ? current.data() : null;
            const state = match.exists() ? match.data() : {players:[],activeCourts:{}};
            if ((previous?.revision || 0) !== expectedWorkout || (match.exists()?state.revision:0) !== expected) throw new Error('CONFLICT');
            const sameDay = previous?.date === date;
            if(sameDay && previous.ended)throw inputError('종료된 운동입니다. 코트 관리에서 운동 다시 열기를 누르거나 다른 날짜를 선택해주세요.');
            if(sameDay && state.players.some(player=>{
                const area=String(player.assignedTo || '').match(/^(?:current|next)Court(\d+)[AB]$/);
                return area && Number(area[1])>courtCount;
            }))throw inputError('줄이려는 코트에 배정된 선수가 있습니다. 해당 코트의 선수를 먼저 대기로 이동해주세요.');
            const players = sameDay ? state.players : options.keepParticipants
                ? state.players.filter(p=>!p.isPlaceholder).map(p=>({...p,gamesPlayed:0,assignedTo:null,assignedOrder:null,present:true,rest:false,restAfterGame:false,leaveAfterGame:false})) : [];
            const activeCourts = Object.fromEntries(Array.from({length:courtCount},(_,i)=>[i+1,sameDay ? state.activeCourts?.[i+1]!==false : true]));
            const next={players,courtCount,activeCourts,call:sameDay ? state.call || null : null};
            if (!sameDay && match.exists()) tx.set(doc(db,'clubs',club.id,'workoutHistory',archiveId), {
                workout: previous, state, archivedAt:serverTimestamp()
            });
            // Reuse today's ID so self applications, approvals and closed signup state survive starting play.
            tx.set(workoutRef,{id:sameDay?previous.id:id,name,date,courtCount,registrationOpen:sameDay?previous.registrationOpen:true,revision:expectedWorkout+1,updatedAt:serverTimestamp()});
            tx.set(stateRef,{...next,revision:expected+1,savedAt:new Date().toISOString(),updatedAt:serverTimestamp()});
            return next;
        });
        stateRevision++; stateSignature = signature(result); workoutRevision++;
    });
}
async function setWorkoutRegistration(registrationOpen) {
    requireAdmin();
    if (typeof registrationOpen !== 'boolean' || workoutRevision === null) throw new Error('운동 정보를 다시 확인해주세요.');
    return enqueue(async () => {
        const expected = workoutRevision;
        await runTransaction(db, async tx => {
            const current = await tx.get(workoutRef);
            if (!current.exists()) throw new Error('먼저 운동을 열어주세요.');
            if (current.data().revision !== expected) throw new Error('CONFLICT');
            if(current.data().ended && registrationOpen)throw inputError('종료된 운동은 코트 관리에서 먼저 다시 열어주세요.');
            tx.update(workoutRef,{registrationOpen,revision:expected+1,updatedAt:serverTimestamp()});
        });
        workoutRevision++;
    });
}

// End/reopen and the final match snapshot commit atomically; retries cannot count twice.
async function changeWorkoutEnded(ended, countCurrent=false) {
    requireAdmin();
    if(workoutRevision===null || stateRevision===null)throw inputError('운동 정보를 다시 확인해주세요.');
    return enqueue(async()=>{
        const expected=stateRevision, expectedWorkout=workoutRevision;
        const result=await runTransaction(db,async tx=>{
            const w=await tx.get(workoutRef), m=await tx.get(stateRef);
            if(!w.exists() || !m.exists())throw inputError('먼저 오늘 운동을 시작해주세요.');
            const workout=w.data(), state=m.data();
            if(state.revision!==expected || workout.revision!==expectedWorkout)throw new Error('CONFLICT');
            if(!!workout.ended===ended)throw inputError(ended?'이미 종료된 운동입니다.':'이미 진행 중인 운동입니다.');
            const next={...state,players:ended?BadmintonState.finishWorkoutPlayers(state.players,countCurrent):BadmintonState.reopenWorkoutPlayers(state.players),call:null,
                revision:expected+1,savedAt:new Date().toISOString(),updatedAt:serverTimestamp()};
            if(ended)tx.set(doc(db,'clubs',club.id,'workoutHistory',crypto.randomUUID()),{workout:{...workout,ended:true,endedAt:next.savedAt},state:next,archivedAt:serverTimestamp()});
            tx.set(stateRef,next);
            tx.update(workoutRef,{ended,endedAt:ended?next.savedAt:null,registrationOpen:false,revision:expectedWorkout+1,updatedAt:serverTimestamp()});
            return next;
        });
        stateRevision++;workoutRevision++;stateSignature=signature(result);
        return result;
    });
}


const requestRef = (workoutId, uid) => doc(db,'clubs',club.id,'workoutRequests',workoutId,'requests',uid);
const linkRef = uid => doc(db,'clubs',club.id,'participantLinks',uid);
async function prepareParticipant() {
    await authReady;
    if(!auth.currentUser) await signInAnonymously(auth);
    const snapshot=await getDocFromServer(linkRef(auth.currentUser.uid));
    return snapshot.exists()?snapshot.data():null;
}
function watchWorkout(callback,onError=()=>{}) {
    return onSnapshot(workoutRef,{includeMetadataChanges:true},snapshot=>callback(snapshot.exists()?snapshot.data():null,{fromCache:snapshot.metadata.fromCache}),onError);
}
function watchOwnRequest(workoutId,callback,onError=()=>{}) {
    if(!auth.currentUser)throw new Error('연결을 다시 확인해주세요.');
    return onSnapshot(requestRef(workoutId,auth.currentUser.uid),snapshot=>callback(snapshot.exists()?snapshot.data():null),onError);
}
async function submitAttendance(workoutId,input) {
    const profile=BadmintonAttendance.profile(input);
    if(!auth.currentUser)throw new Error('연결을 다시 확인해주세요.');
    const uid=auth.currentUser.uid;
    return runTransaction(db,async tx=>{
        const current=await tx.get(workoutRef), previous=await tx.get(requestRef(workoutId,uid));
        if(!current.exists() || current.data().id!==workoutId || !current.data().registrationOpen)
            throw new Error('운동이 바뀌었거나 신청이 마감되었습니다. 다시 확인해주세요.');
        if(previous.exists())return previous.data();
        const data={uid,workoutId,profile,status:'pending',createdAt:serverTimestamp()};
        tx.set(requestRef(workoutId,uid),data);return data;
    });
}
function watchAttendance(workoutId,callback,onError=()=>{}) {
    requireAdmin();
    return onSnapshot(collection(db,'clubs',club.id,'workoutRequests',workoutId,'requests'),
        snapshot=>callback(snapshot.docs.map(item=>({...item.data(),uid:item.id}))),onError);
}
async function getParticipantLink(uid) {
    requireAdmin();const snapshot=await getDocFromServer(linkRef(uid));return snapshot.exists()?snapshot.data():null;
}
async function reviewAttendance(workoutId,uid,decision) {
    requireAdmin();
    if(!['approve','reject'].includes(decision.action))throw inputError('신청 처리 방법을 확인해주세요.');
    return enqueue(async()=>{
        const result=await runTransaction(db,async tx=>{
            const current=await tx.get(workoutRef), application=await tx.get(requestRef(workoutId,uid));
            if(!current.exists() || current.data().id!==workoutId)throw inputError('운동이 바뀌었습니다. 새로고침해주세요.');
            if(current.data().ended)throw inputError('종료된 운동의 신청은 처리할 수 없습니다.');
            if(!application.exists())throw inputError('신청을 찾을 수 없습니다.');
            const request=application.data();if(request.status!=='pending')return null;
            if(decision.action==='reject'){
                tx.update(requestRef(workoutId,uid),{status:'rejected',reviewedAt:serverTimestamp()});return null;
            }
            const roster=await tx.get(membersRef), match=await tx.get(stateRef), savedLink=await tx.get(linkRef(uid));
            if(!match.exists())throw inputError('운동 경기 데이터가 없습니다.');
            const members=roster.exists()?roster.data().members:[];
            let member;
            const linkedId=savedLink.exists()?savedLink.data().memberId:null;
            if(decision.memberKey){
                member=members.find((m,i)=>(m.id || `legacy:${i}`)===decision.memberKey);
                if(!member || decision.memberFingerprint && decision.memberFingerprint!==JSON.stringify(member))throw inputError('회원 목록이 바뀌었습니다. 새로고침해주세요.');
                if(linkedId && member.id!==linkedId)throw inputError('이미 다른 선수와 연결된 신청입니다. 관리자에게 연결 확인이 필요합니다.');
            }else{
                if(linkedId && members.some(m=>m.id===linkedId))throw inputError('이미 연결된 선수를 선택해주세요.');
                const name=String(decision.name || request.profile.name).trim();
                if(!name || name.length>40)throw inputError('이름을 1~40자로 입력해주세요.');
                if(members.some(m=>m.name===name))throw inputError('같은 이름의 회원이 있습니다. 기존 선수와 연결하거나 이름에 구분 표시를 추가해주세요.');
                if(members.length>=2000)throw inputError('회원 수가 너무 많습니다. 명단을 확인해주세요.');
                member={id:crypto.randomUUID(),name,type:'member',selected:false};members.push(member);
            }
            if(!member.id)member.id=crypto.randomUUID();
            for(const field of ['ageGroup','gender','grade']){
                if(decision.updateProfile || !member[field])member[field]=request.profile[field];
            }
            const state=match.data(), players=BadmintonState.normalizePlayers(state.players);
            const present=players.find(p=>!p.isPlaceholder && (p.id===member.id || p.name===member.name));
            if(present && !decision.memberKey)throw inputError('오늘 참석 명단에 같은 이름의 선수가 있습니다. 이름에 구분 표시를 추가하거나 기존 선수 정보를 먼저 확인해주세요.');
            if(present){
                for(const field of ['ageGroup','gender','grade'])present[field]=member[field] || '';
                players.filter(p=>p.isPlaceholder && (p.originalPlayerId===present.id || !p.originalPlayerId && p.originalPlayer===present.name)).forEach(p=>{
                    for(const field of ['ageGroup','gender','grade'])p[field]=member[field] || '';
                });
            }else{
                if(players.length>=500)throw inputError('참가자 수가 너무 많습니다. 명단을 확인해주세요.');
                players.push({...member,selected:true,assignedTo:null,assignedOrder:null,gamesPlayed:0});
            }
            const next={...state,players,revision:(state.revision || 0)+1,savedAt:new Date().toISOString(),updatedAt:serverTimestamp()};
            const memberRevision=(roster.exists()?roster.data().revision:0)+1;
            const profile={name:member.name,ageGroup:member.ageGroup || '',gender:member.gender || '',grade:member.grade || ''};
            tx.set(stateRef,next);tx.set(membersRef,{members,revision:memberRevision,updatedAt:serverTimestamp()});
            tx.set(linkRef(uid),{memberId:member.id,profile,updatedAt:serverTimestamp()});
            tx.update(requestRef(workoutId,uid),{status:'approved',memberId:member.id,reviewedAt:serverTimestamp()});
            return {state:next,members,memberRevision};
        });
        if(result){stateRevision=result.state.revision;stateSignature=signature(result.state);membersRevision=result.memberRevision;membersSignature=JSON.stringify(result.members);}
    });
}

async function renameClub(name) {
    requireAdmin();name=name.trim();if(!name || name.length>40)throw new Error('클럽 이름을 1~40자로 입력해주세요.');
    await runTransaction(db,async tx=>{const current=await tx.get(clubRef);if(!current.exists())throw new Error('클럽 설정이 없습니다.');tx.update(clubRef,{name,updatedAt:serverTimestamp()});});
}
async function createClub(id,name) {
    await authReady;name=name.trim();
    if(!auth.currentUser || auth.currentUser.isAnonymous)throw new Error('먼저 Google 계정으로 로그인해주세요.');
    if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id) || id==='gangho' || !name || name.length>40)throw new Error('클럽 코드는 영문 소문자·숫자·하이픈 2~40자, 이름은 1~40자로 입력해주세요.');
    const ref=doc(db,'clubs',id), uid=auth.currentUser.uid;
    await runTransaction(db,async tx=>{
        if((await tx.get(ref)).exists())throw new Error('이미 사용 중인 클럽 코드입니다.');
        tx.set(ref,{name,ownerUid:uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
        tx.set(doc(db,'clubs',id,'admins',uid),{role:'admin'});
    });
    return club.url('index.html',id);
}
function watchMatchStateFromFirebase(callback,onError=()=>{}) {
    return onSnapshot(stateRef,{includeMetadataChanges:true},snapshot=>callback(snapshot.exists()?snapshot.data():null,{fromCache:snapshot.metadata.fromCache}),onError);
}
const api = {getClubMetadata:async()=>{const snapshot=await getDocFromServer(clubRef);return snapshot.exists()?snapshot.data():null;},authReady,getAccess,loadAdminData,saveMatchStateToFirebase,saveMembers,saveRegistration,flush,localSnapshot,initializeState,
    prepareParticipant,watchWorkout,watchOwnRequest,submitAttendance,watchAttendance,getParticipantLink,reviewAttendance,getWorkout,openWorkout,setWorkoutRegistration,changeWorkoutEnded,renameClub,createClub,importLegacyMembers,watchMatchStateFromFirebase,
    getIdentity:async()=>{await authReady;return auth.currentUser;},
    loginWithGoogle:()=>{
        const provider=new GoogleAuthProvider();
        provider.setCustomParameters({prompt:'select_account'});
        return signInWithPopup(auth,provider);
    },
    logout:()=>signOut(auth),onAuth:callback=>onAuthStateChanged(auth,callback)};
window.ganghoFirebase=api;
export default api;

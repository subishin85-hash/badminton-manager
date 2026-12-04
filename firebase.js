import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getFirestore, doc, getDocFromServer, onSnapshot, serverTimestamp, runTransaction } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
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
const membersRef = doc(db, 'clubs', club.id, 'private', 'members');
let access = null, stateRevision = null, membersRevision = null;
let stateSignature = null, membersSignature = null, pending = Promise.resolve(), blocked = false, lastError = null;
const clean = value => JSON.parse(JSON.stringify(value));
const signature = state => JSON.stringify({players:state.players || [],activeCourts:state.activeCourts || {},call:state.call || null});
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
    access = {user:auth.currentUser,uid:auth.currentUser?.uid,admin,metadata:metadata.exists()?metadata.data():null};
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
        catch(error) {blocked=true;lastError=error;status(error.message==='CONFLICT'?'다른 기기에서 변경했습니다. 백업을 받은 뒤 새로고침해주세요.':'저장하지 못했습니다. 백업을 받은 뒤 연결·권한을 확인하고 새로고침해주세요.',true);throw error;}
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
        const currentState=saveState?await tx.get(stateRef):null;
        const currentMembers=saveMembers?await tx.get(membersRef):null;
        if(saveState && (currentState.exists()?currentState.data().revision:0)!==expectedState ||
           saveMembers && (currentMembers.exists()?currentMembers.data().revision:0)!==expectedMembers)throw new Error('CONFLICT');
        if(saveState)tx.set(stateRef,{players:state.players || [],activeCourts:state.activeCourts || {},call:state.call || null,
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
async function renameClub(name) {
    requireAdmin();name=name.trim();if(!name || name.length>40)throw new Error('클럽 이름을 1~40자로 입력해주세요.');
    await runTransaction(db,async tx=>{const current=await tx.get(clubRef);if(!current.exists())throw new Error('클럽 설정이 없습니다.');tx.update(clubRef,{name,updatedAt:serverTimestamp()});});
}
async function createClub(id,name) {
    await authReady;name=name.trim();
    if(!auth.currentUser)throw new Error('먼저 로그인해주세요.');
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
    renameClub,createClub,importLegacyMembers,watchMatchStateFromFirebase,
    getIdentity:async()=>{await authReady;return auth.currentUser;},
    loginWithGoogle:()=>{
        const provider=new GoogleAuthProvider();
        provider.setCustomParameters({prompt:'select_account'});
        return signInWithPopup(auth,provider);
    },
    logout:()=>signOut(auth),onAuth:callback=>onAuthStateChanged(auth,callback)};
window.ganghoFirebase=api;
export default api;

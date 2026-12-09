import api from './api.js?v=20261209-operator-fixes';
const club=window.badmintonClub;
const workspace=document.querySelector('.court-layout, .register-container');
document.getElementById('adminGateNotice')?.remove();
const bar=document.createElement('section');bar.className='club-toolbar';
const status=document.createElement('span');status.id='clubSyncStatus';status.setAttribute('role','status');status.textContent='관리자 권한 확인 중…';
const home=document.createElement('a');home.href=club.url('index.html');home.textContent='클럽 홈';
const view=document.createElement('a');view.href=club.url('view.html');view.textContent='관람 화면';
const backup=document.createElement('button');backup.type='button';backup.textContent='이 기기 백업';backup.onclick=club.downloadBackup;
const reload=document.createElement('button');reload.type='button';reload.textContent='새로고침';reload.hidden=true;reload.onclick=()=>location.reload();
bar.append(home,view,backup,reload,status);document.body.prepend(bar);
let saving=false;
function lock(message){workspace.inert=true;status.textContent=message;status.className='sync-error';reload.hidden=false;}
window.addEventListener('club-sync-status',event=>{
    saving=event.detail.message==='저장 중…';
    if(event.detail.error)lock(event.detail.message);else status.textContent=event.detail.message;
});
window.addEventListener('beforeunload',event=>{if(saving || window.courtHasPendingChanges?.()){event.preventDefault();event.returnValue='';}});
let navigating=false;
for(const link of [home,view])link.addEventListener('click',async event=>{
    if(event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;
    event.preventDefault();if(navigating)return;navigating=true;workspace.inert=true;
    try{
        window.stopPendingSpeech?.();
        if(window.flushCourtChanges)await window.flushCourtChanges();else await api.flush();
        location.href=link.href;
    }catch(error){lock('저장을 완료하지 못했습니다. 백업을 받은 뒤 새로고침해주세요.');navigating=false;}
});

try {
    const access=await api.getAccess();
    if(!access.admin){status.textContent='이 클럽의 관리자 로그인이 필요합니다. 클럽 홈으로 이동해주세요.';}
    else {
        const data=await api.loadAdminData();
        if(!data.state)status.textContent='클럽 홈에서 기존 데이터 가져오기 또는 새 운동 시작을 먼저 선택해주세요.';
        else {
            const storage=club.storage;
            // Preserve a recovery snapshot before replacing this device's cache.
            const recovery={at:new Date().toISOString(),state:storage.getItem('ganghoCourtState'),members:storage.getItem('ganghoMemberList')};
            if (!storage.getItem('beforeServerLoad')) storage.setItem('beforeServerLoad',JSON.stringify(recovery));
            let snapshots=[];
            const snapshotText=storage.getItem('recoverySnapshots');
            try{const parsed=JSON.parse(snapshotText || '[]');if(Array.isArray(parsed))snapshots=parsed.filter(item=>item && typeof item==='object');}
            catch(error){try{storage.setItem('recoverySnapshotsInvalid',snapshotText);}catch{ /* Recovery metadata must not block loading valid server data. */ }}
            const last=snapshots[snapshots.length-1];
            if(!last || last.state!==recovery.state || last.members!==recovery.members) snapshots.push(recovery);
            storage.setItem('recoverySnapshots',JSON.stringify(snapshots.slice(-20)));
            storage.setItem('ganghoCourtState',JSON.stringify(data.state.players));
            storage.setItem('selectedPlayers',JSON.stringify(data.state.players.filter(p=>!p.isPlaceholder)));
            storage.setItem('courtCount',String(BadmintonState.courtCount(data.state)));
            storage.setItem('ganghoActiveCourts',JSON.stringify(data.state.activeCourts || {}));
            storage.setItem('ganghoMemberList',JSON.stringify(data.members));
            storage.setItem('lastCourtCall',JSON.stringify(data.state.call || null));
            window.clubInitialState=data.state;
            document.querySelectorAll('[data-club-title]').forEach(el=>el.textContent=access.metadata.name + (el.dataset.clubTitle || ''));
            const script=document.createElement('script');script.src=document.body.classList.contains('court-body')?'court.js?v=20261209-operator-fixes':'register.js?v=20261209-operator-fixes';
            await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.body.append(script);});
            workspace.hidden=false;workspace.inert=false;status.textContent='서버 최신 데이터 연결 완료';
            api.onAuth(user=>{if(user?.uid!==access.uid)lock('로그인 상태가 변경됐습니다. 클럽 홈에서 다시 로그인해주세요.');});
        }
    }
} catch(error){console.error(error);status.textContent='클럽 정보를 불러오지 못했습니다. 인터넷 연결과 Firebase 설정을 확인해주세요.';status.className='sync-error';}

window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});

import api from './api.js?v=20261219-court-fit';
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
            const script=document.createElement('script');script.src=document.body.classList.contains('court-body')?'court.js?v=20261219-silent-empty-call':'register.js?v=20261219-court-fit';
            await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.body.append(script);});
            workspace.hidden=false;workspace.inert=false;status.textContent='서버 최신 데이터 연결 완료';
            if(document.body.classList.contains('court-body')){setupCourtLayout();await setupWorkoutLifecycle();}
            else {const workout=await api.getWorkout();if(workout?.ended){document.getElementById('completeBtn').disabled=true;status.textContent='오늘 운동이 종료되었습니다. 회원 정보 수정은 가능하며, 참석자 저장은 클럽 홈에서 다음 운동을 시작하거나 운동을 다시 연 뒤 진행해주세요.';}}
            api.onAuth(user=>{if(user?.uid!==access.uid)lock('로그인 상태가 변경됐습니다. 클럽 홈에서 다시 로그인해주세요.');});
        }
    }
} catch(error){console.error(error);status.textContent='클럽 정보를 불러오지 못했습니다. 인터넷 연결과 Firebase 설정을 확인해주세요.';status.className='sync-error';}

window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});

async function setupWorkoutLifecycle(){
    const end=document.getElementById('endWorkoutBtn'), reopen=document.getElementById('reopenEndedWorkoutBtn'), notice=document.getElementById('courtWorkoutStatus');
    const dialog=document.getElementById('endWorkoutDialog');
    let busy=false, workout=await api.getWorkout();
    function draw(w){
        workout=w;const ended=!!w?.ended;
        notice.textContent=w?`${w.date} · ${w.name} · ${ended?'오늘 운동이 종료되었습니다. 마지막 기록을 표시합니다.':'운동 진행 중'}`:'오늘 운동을 먼저 시작해주세요.';
        end.hidden=ended;end.disabled=!w || busy;reopen.hidden=!ended;reopen.disabled=busy;
        for(const selector of ['.court-title-bar','.court-main-area','.right-area']){
            const node=document.querySelector(selector);if(node)node.inert=ended || busy;
        }
        // Statistics and starting another date remain available after ending.
        if(ended){document.querySelector('.court-title-bar').inert=false;
            for(const button of document.querySelectorAll('.court-title-bar button'))button.disabled=!['showStatsBtn','resetWorkoutBtn'].includes(button.id);
        }
        if(ended)window.stopPendingSpeech?.();
    }
    draw(workout);
    api.watchWorkout(w=>{draw(w);},()=>lock('운동 상태를 확인하지 못했습니다. 새로고침해주세요.'));
    end.onclick=()=>{
        if(busy || !workout || workout.ended)return;
        const state=api.localSnapshot(), current=state.players.filter(p=>/^currentCourt\d+[AB]$/.test(p.assignedTo || ''));
        document.getElementById('endWorkoutSummary').textContent=`참석 ${state.players.filter(p=>!p.isPlaceholder).length}명 · 현재 경기 중 ${new Set(current.map(BadmintonState.personId)).size}명`;
        document.getElementById('countFinalGames').checked=false;dialog.returnValue='';dialog.showModal();
    };
    async function change(ended){
        if(busy)return;busy=true;draw(workout);
        try{
            window.stopPendingSpeech?.();await window.flushCourtChanges();
            await api.changeWorkoutEnded(ended,ended && document.getElementById('countFinalGames').checked);
            await api.flush();location.reload();
        }catch(error){lock(error.message || '저장하지 못했습니다. 새로고침해주세요.');}
        finally{busy=false;}
    }
    dialog.addEventListener('close',()=>{if(dialog.returnValue==='end')change(true);});
    reopen.onclick=()=>{if(confirm('운동을 다시 열까요? 경기 횟수는 유지하고 코트 배정은 대기로 돌립니다. 참석 신청은 마감 상태로 유지됩니다.'))change(false);};
}

function setupCourtLayout(){
const courtCount=BadmintonState.courtCount(window.clubInitialState);
const courtCards=document.getElementById('courtCards');
const courtLayout=document.querySelector('.court-layout');
courtLayout.dataset.courtCount=String(courtCount);
courtLayout.classList.toggle('single-court-row',courtCount<=5);
courtLayout.style.setProperty('--court-columns',String(courtCount<=5?courtCount:courtCount>=9?5:4));
let fitFrame;
function fitCourtRow(){
    cancelAnimationFrame(fitFrame);
    fitFrame=requestAnimationFrame(()=>{
        if(courtLayout.hidden)return;
        const height=window.visualViewport?.height || innerHeight;
        courtLayout.style.setProperty('--court-card-height',Math.max(460,Math.floor(height-courtCards.getBoundingClientRect().top-12))+'px');
        const side=document.querySelector('.right-area');
        courtLayout.style.setProperty('--court-side-height',Math.max(300,Math.floor(height-side.getBoundingClientRect().top-12))+'px');
    });
}
window.addEventListener('resize',fitCourtRow);
window.visualViewport?.addEventListener('resize',fitCourtRow);
const fitObserver=new ResizeObserver(fitCourtRow);
for(const node of document.querySelectorAll('.court-title-bar,.workout-lifecycle,.club-toolbar'))fitObserver.observe(node);

fitCourtRow();
}

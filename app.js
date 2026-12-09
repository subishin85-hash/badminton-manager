import api from './api.js?v=20261209-workout-end';
let currentWorkout = null, currentMatch = null, currentMembers=[], stopAttendance=()=>{}, attendanceGeneration=0;
const club=window.badmintonClub, $=id=>document.getElementById(id);
$('spectatorLink').href=club.url('view.html');$('registerLink').href=club.url('register.html');$('courtLink').href=club.url('court.html');
$('clubCode').value=club.id;
$('shareUrl').value=club.url('view.html');$('joinShareUrl').value=BadmintonQr.shareInfo(location.href,club.id).url;
$('backupBtn').onclick=club.downloadBackup;
function message(text,error=false){$('homeStatus').textContent=text;$('homeStatus').classList.toggle('sync-error',error);}
function authError(error) {
    const messages={
        'auth/popup-blocked':'로그인 창이 차단됐습니다. 이 사이트의 팝업을 허용한 뒤 Google 로그인 버튼을 다시 눌러주세요.',
        'auth/popup-closed-by-user':'로그인 창이 닫혔습니다. Google 로그인 버튼을 다시 눌러주세요.',
        'auth/cancelled-popup-request':'로그인 창을 확인해주세요. 여러 번 누르셨다면 잠시 후 다시 시도해주세요.',
        'auth/unauthorized-domain':'현재 사이트의 로그인이 허용되지 않았습니다. Firebase 승인된 도메인 설정을 확인해주세요.',
        'auth/operation-not-allowed':'Firebase에서 Google 로그인을 사용 설정해주세요.',
        'auth/network-request-failed':'로그인 서버에 연결하지 못했습니다. 인터넷 연결을 확인해주세요.'
    };
    return messages[error.code] || 'Google 로그인하지 못했습니다. Firebase 설정을 확인하고 다시 시도해주세요.';
}
async function action(button,work){button.disabled=true;try{await work();}catch(error){console.error(error);message(error.code?.startsWith('auth/')?authError(error):error.code==='permission-denied'?'클럽 권한 또는 Firebase 보안 규칙을 확인해주세요.':error.message,true);}finally{button.disabled=false;}}
function showIdentity(user) {
    if(user?.isAnonymous)user=null;
    $('loginPanel').hidden=!!user;$('accountPanel').hidden=!user;$('createPanel').hidden=!user;
    $('accountInfo').textContent=user?.email || '';$('accountUid').textContent=user?.uid?`계정 UID: ${user.uid}`:'';
}
async function refresh(){
    try{
        showIdentity(await api.getIdentity());
        const access=await api.getAccess();
        const name=access.metadata?.name || (club.id==='gangho'?'강호클럽':club.id);
        $('clubTitle').textContent=name;document.title=name+' 배드민턴';
        showIdentity(access.user);
        $('importMembersBtn').hidden=!access.admin || club.id!=='gangho';
        $('adminPanel').hidden=!access.admin;$('registerLink').hidden=!access.admin;$('courtLink').hidden=!access.admin;
        $('initializePanel').hidden=true;$('workoutPanel').hidden=true;$('attendancePanel').hidden=true;$('joinQrPanel').hidden=true;stopAttendance();attendanceGeneration++;
        if(access.admin){
            $('clubNameInput').value=name;renderJoinQr(name);$('joinQrPanel').hidden=false;
            const data=await api.loadAdminData();
            currentMatch=data.state;currentMembers=data.members;currentWorkout=await api.getWorkout();renderWorkout();$('workoutPanel').hidden=false;
            await renderAttendance();
            $('initializePanel').hidden=!!data.state;
            $('importLegacyBtn').hidden=club.id!=='gangho';
            message(data.state?'관리자로 연결되었습니다.':'가져올 경기 데이터를 선택해주세요.');
        }else message(access.user?'로그인되었습니다. 현재 클럽의 관리자 지정이 필요합니다.':access.metadata?'관람은 로그인 없이 이용할 수 있습니다.':'클럽 설정이 아직 없습니다. 관리자가 Firebase 설정을 완료해야 합니다.');
    }catch(error){console.error(error);for(const id of ['adminPanel','initializePanel','workoutPanel','attendancePanel','joinQrPanel','registerLink','courtLink'])$(id).hidden=true;message($('accountPanel').hidden?'클럽에 연결하지 못했습니다. 인터넷 연결과 Firebase 설정을 확인해주세요.':'로그인은 완료됐습니다. 클럽 설정·관리자 권한과 Firebase 보안 규칙을 확인해주세요.',true);}
}
$('switchClubForm').onsubmit=event=>{event.preventDefault();location.href=club.url('index.html',$('clubCode').value.trim());};
$('googleLoginBtn').onclick=event=>action(event.currentTarget,async()=>{await api.loginWithGoogle();await refresh();});
$('logoutBtn').onclick=event=>action(event.currentTarget,async()=>{await api.logout();location.reload();});
$('importMembersBtn').onclick=event=>action(event.currentTarget,async()=>{if(!confirm('이 기기에 보관된 기존 회원을 추가할까요? 서버에 이미 있는 회원 정보는 유지됩니다.'))return;club.downloadBackup();await api.importLegacyMembers();message('기존 회원 명단을 가져왔습니다.');});
$('renameForm').onsubmit=event=>{event.preventDefault();action(event.submitter,async()=>{await api.renameClub($('clubNameInput').value);await refresh();message('클럽 이름을 저장했습니다.');});};
$('createClubForm').onsubmit=event=>{event.preventDefault();action(event.submitter,async()=>{location.href=await api.createClub($('newClubCode').value.trim(),$('newClubName').value);});};
for(const [id,source] of [['importLocalBtn','local'],['importLegacyBtn','legacy']])$(id).onclick=event=>action(event.currentTarget,async()=>{
    if(!confirm('선택한 데이터를 새 클럽 저장 위치로 복사할까요? 기존 데이터는 그대로 보존됩니다.'))return;
    club.downloadBackup();await api.initializeState(source);const target=new URL(club.url('index.html'));target.searchParams.set('setup','1');location.href=target.href;
});
window.addEventListener('club-sync-status',event=>{if(event.detail.error)message(event.detail.message,true);});
await refresh();

function renderWorkout() {
    const w=currentWorkout;
    $('workoutStatus').textContent=w?`${w.date} · ${w.name} · ${BadmintonState.courtCount(w)}개 코트 · ${w.ended?'운동 종료':w.registrationOpen?'참석 신청 중':'참석 신청 마감'}`:'아직 열린 운동이 없습니다. 기존 경기 데이터는 유지되고 있습니다.';
    $('closeWorkoutBtn').hidden=!w?.registrationOpen;
    $('reopenWorkoutBtn').hidden=!w || w.registrationOpen || w.ended;
    $('openWorkoutBtn').disabled=false;
    if(!$('workoutCourtCount').dataset.ready){$('workoutCourtCount').value=String(BadmintonState.courtCount(w || currentMatch));$('workoutCourtCount').dataset.ready='true';}
    $('keepWorkoutParticipants').checked=new URLSearchParams(location.search).get('setup')==='1' || w?.date===$('workoutDate').value;
    $('keepParticipantsLabel').textContent=`현재 참석자 ${(currentMatch?.players || []).filter(p=>!p.isPlaceholder).length}명을 다음 운동에도 유지`; 
    const now=new Date(), date=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    if(!$('workoutDate').value)$('workoutDate').value=date;
    if(!$('workoutName').value)$('workoutName').value=w?.name || '정기 운동';
    const updateKeep=()=>{const same=currentWorkout?.date===$('workoutDate').value;$('keepParticipantsRow').hidden=same;$('openWorkoutBtn').textContent=same && currentWorkout?.ended?'종료 기록 / 운동 다시 열기 → 코트 관리':'오늘 운동 시작 → 코트 관리';};
    $('workoutDate').onchange=updateKeep;updateKeep();
}
$('courtLink').onclick=event=>{event.preventDefault();if(currentWorkout?.ended){location.href=club.url('court.html');return;}$('openWorkoutForm').requestSubmit($('openWorkoutBtn'));};
$('openWorkoutForm').onsubmit=event=>{
    event.preventDefault();
    action(event.submitter,async()=>{
        const count=(currentMatch?.players || []).filter(p=>!p.isPlaceholder).length;
        const sameDay=currentWorkout?.date===$('workoutDate').value;
        if(sameDay && currentWorkout?.ended){await api.flush();location.href=club.url('court.html');return;}
        const keep=$('keepWorkoutParticipants').checked;
        const detail=sameDay?'오늘 참석자·신청 내역·기존 경기 배정과 횟수는 유지됩니다.':`이전 경기 상태를 보관하고 경기 배정과 횟수를 새로 시작합니다. 참석자는 ${keep?count+'명 유지':'새 명단으로 시작'}합니다. 회원 정보는 유지됩니다.`;
        if(!confirm(`${$('workoutCourtCount').value}개 코트로 오늘 운동을 시작할까요?\n${detail}`))return;
        await api.openWorkout($('workoutName').value,$('workoutDate').value,Number($('workoutCourtCount').value),{keepParticipants:keep});
        await api.flush();
        location.href=club.url('court.html');
    });
};
for(const [id,open] of [['closeWorkoutBtn',false],['reopenWorkoutBtn',true]])$(id).onclick=event=>action(event.currentTarget,async()=>{
    await api.setWorkoutRegistration(open);await refresh();
});

async function renderAttendance(){
    $('attendancePanel').hidden=false;
    $('attendanceRequests').replaceChildren();
    if(!currentWorkout){$('attendanceStatus').textContent='운동을 열면 참가자의 참석 신청을 확인할 수 있습니다.';return;}
    const generation=attendanceGeneration, workoutId=currentWorkout.id;
    stopAttendance=api.watchAttendance(workoutId,async requests=>{
        try{
            const pending=requests.filter(r=>r.status==='pending');
            const links=await Promise.all(pending.map(r=>api.getParticipantLink(r.uid)));
            if(generation!==attendanceGeneration)return;
            $('attendanceRequests').replaceChildren();
            $('attendanceStatus').textContent=`확인 대기 ${pending.length}명 · 승인 ${requests.filter(r=>r.status==='approved').length}명`;
            pending.forEach((request,index)=>{
                const card=document.createElement('section');card.className='attendance-request';
                const info=document.createElement('p');info.textContent=[request.profile.name,request.profile.ageGroup,request.profile.gender,request.profile.grade+'급'].join(' · ');
                const select=document.createElement('select');select.setAttribute('aria-label',request.profile.name+' 기존 선수 연결');
                const add=document.createElement('option');add.value='';add.textContent='새 회원으로 등록';select.append(add);
                currentMembers.forEach((member,i)=>{const option=document.createElement('option');option.value=member.id || `legacy:${i}`;option.textContent=[member.name,member.ageGroup||'나이 미지정',member.gender||'성별 미지정',member.grade||'급수 미지정'].join(' · ');select.append(option);});
                const candidates=BadmintonAttendance.candidates(currentMembers,request,links[index]);
                if(candidates.length===1)select.value=candidates[0].member.id || `legacy:${candidates[0].index}`;
                const note=document.createElement('p');note.textContent=links[index]?'이 기기에서 이전에 연결한 선수를 확인해주세요.':candidates.length?'같은 이름의 기존 선수를 찾았습니다. 동일인인지 확인해주세요.':'새 회원으로 등록하거나 기존 선수와 직접 연결할 수 있습니다.';
                const name=document.createElement('input');name.value=request.profile.name;name.maxLength=40;name.setAttribute('aria-label',request.profile.name+' 신규 등록 이름');
                const label=document.createElement('label');label.className='alert-toggle';
                const update=document.createElement('input');update.type='checkbox';label.append(update,document.createTextNode('기존 나이대·성별·급수를 신청한 정보로 변경 (미지정 정보는 승인 시 보충)'));
                const existing=document.createElement('p');
                const show=()=>{const member=currentMembers.find((m,i)=>(m.id || `legacy:${i}`)===select.value);name.hidden=!!member;label.hidden=!member;existing.textContent=member?'기존 정보: '+[member.name,member.ageGroup||'미지정',member.gender||'미지정',member.grade||'미지정'].join(' · '):'동명이인은 이름에 구분 표시를 추가해주세요.';};
                select.onchange=show;show();
                const approve=document.createElement('button');approve.textContent='확인 후 오늘 참석 승인';
                const reject=document.createElement('button');reject.textContent='신청 거절';
                approve.onclick=()=>action(approve,async()=>{
                    if(!confirm(`${request.profile.name}님의 참석을 승인할까요?\n${select.value?'선택한 기존 선수와 연결합니다.':'새 회원으로 등록합니다.'}`))return;
                    reject.disabled=true;try{await api.reviewAttendance(workoutId,request.uid,{action:'approve',memberKey:select.value,memberFingerprint:JSON.stringify(currentMembers.find((m,i)=>(m.id || `legacy:${i}`)===select.value)),name:name.value,updateProfile:update.checked});await refresh();}finally{reject.disabled=false;}
                });
                reject.onclick=()=>action(reject,async()=>{if(!confirm(request.profile.name+'님의 신청을 거절할까요?'))return;approve.disabled=true;try{await api.reviewAttendance(workoutId,request.uid,{action:'reject'});await refresh();}finally{approve.disabled=false;}});
                card.append(info,note,select,existing,name,label,approve,reject);$('attendanceRequests').append(card);
            });
        }catch(error){console.error(error);$('attendanceStatus').textContent='신청 정보를 불러오지 못했습니다. 새로고침해주세요.';}
    },error=>{console.error(error);$('attendanceStatus').textContent='신청 목록 연결이 끊겼습니다. 새로고침해주세요.';});
}
window.addEventListener('pagehide',()=>stopAttendance());
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});

function renderJoinQr(name){
    const info=BadmintonQr.shareInfo(location.href,club.id);
    $('joinShareUrl').value=info.url;$('qrPrintedUrl').textContent=info.url;
    $('qrClubName').textContent=name;$('qrPreviewNote').hidden=!info.preview;
    $('joinQrImage').replaceChildren();$('qrStatus').textContent='같은 QR을 다음 운동에도 계속 사용할 수 있습니다.';
    try{
        $('joinQrImage').append(BadmintonQr.qrCanvas(info.url));
        $('saveJoinQrBtn').disabled=false;$('printJoinQrBtn').disabled=false;
    }catch(error){$('qrStatus').textContent=error.message;$('saveJoinQrBtn').disabled=true;$('printJoinQrBtn').disabled=true;}
}
$('copyJoinUrlBtn').onclick=async()=>{
    const input=$('joinShareUrl');
    try{await navigator.clipboard.writeText(input.value);$('qrStatus').textContent='참석 신청 주소를 복사했습니다.';}
    catch{input.scrollIntoView({block:'center'});input.focus();input.select();$('qrStatus').textContent='주소를 선택했습니다. 복사 메뉴 또는 ⌘C로 복사해주세요.';}
};
$('saveJoinQrBtn').onclick=event=>action(event.currentTarget,async()=>{
    if(document.fonts)await document.fonts.ready;
    const canvas=BadmintonQr.poster($('qrClubName').textContent,$('joinShareUrl').value);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw new Error('이미지를 저장하지 못했습니다. QR 안내문 인쇄를 이용해주세요.');
    const objectUrl=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=objectUrl;a.download=`badminton-${club.id}-attendance-qr.png`;a.click();
    setTimeout(()=>URL.revokeObjectURL(objectUrl),10000);
    $('qrStatus').textContent='QR 안내 이미지를 저장했습니다. 참가자에게 보여주거나 공유해주세요.';
});
$('printJoinQrBtn').onclick=()=>window.print();

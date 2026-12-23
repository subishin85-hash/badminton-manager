import api from './api.js?v=20261222-fixes';
const club=window.badmintonClub,$=id=>document.getElementById(id);
$('joinViewLink').href=club.url('view.html');$('joinViewLink').textContent='내 경기 확인 / 경기 종료';$('joinHomeLink').href=club.url('index.html');
for(const [id,values] of [['joinAge',BadmintonAttendance.ages],['joinGrade',BadmintonAttendance.grades]]){
    for(const value of ['',...values]){const option=document.createElement('option');option.value=value;option.textContent=value || '선택해주세요';$(id).append(option);}
}
let workout=null, request=null, stopRequest=()=>{}, stopWorkout=()=>{}, starting=false, submitting=false;
function fill(profile){if(!profile)return;for(const [id,key]of [['joinName','name'],['joinAge','ageGroup'],['joinGender','gender'],['joinGrade','grade']])$(id).value=profile[key] || '';}
try{fill(JSON.parse(club.storage.getItem('joinProfile') || 'null'));}catch{ /* An invalid cache must not prevent attendance. */ }
function draw(){
    $('joinWorkout').textContent=workout?`${workout.date} · ${workout.name}`:'오늘 운동이 아직 열리지 않았습니다.';
    $('joinForm').hidden=!workout?.registrationOpen || !!request;
    $('joinSubmit').disabled=submitting;
    $('joinResult').textContent=workout?.ended?'오늘 운동이 종료되었습니다. 다음 운동에 참석 신청해주세요.':request?({pending:'참석 신청을 보냈습니다. 관리자 확인을 기다려주세요.',approved:'오늘 참석이 확인되었습니다. 경기 현황에서 배정을 확인하세요.',rejected:'이번 신청이 승인되지 않았습니다. 현장 관리자에게 문의해주세요.'}[request.status] || ''):workout&&!workout.registrationOpen?'참석 신청이 마감되었습니다. 현장 관리자에게 문의해주세요.':'';
}
function fail(error){
    console.error(error);$('joinRetry').hidden=false;
    $('joinStatus').textContent=error.code==='auth/operation-not-allowed'?'참석 신청 준비가 아직 완료되지 않았습니다. 현장 관리자에게 문의해주세요.':error.message || '연결하지 못했습니다. 다시 확인해주세요.';
    $('joinStatus').className='sync-error';$('joinForm').hidden=true;
}
async function start(){
    if(starting)return;starting=true;stopRequest();stopWorkout();$('joinRetry').hidden=true;
    try{
        const metadata=await api.getClubMetadata();if(!metadata)throw new Error('클럽 주소를 확인해주세요.');
        $('joinTitle').textContent=metadata.name+' 참석 신청';
        const link=await api.prepareParticipant();
        if(!club.storage.getItem('joinProfile'))fill(link?.profile);
        $('joinStatus').textContent='입력 정보를 확인하고 오늘 참석을 신청해주세요.';$('joinStatus').className='';
        stopWorkout=api.watchWorkout(async(value,meta)=>{
            if(meta?.fromCache){$('joinConnection').textContent='연결 확인 중입니다. 신청 가능 여부는 서버에서 다시 확인합니다.';return;}
            $('joinConnection').textContent='';
            if(workout?.id!==value?.id){
                stopRequest();request=null;workout=value;draw();
                if(value){stopRequest=api.watchOwnRequest(value.id,(data)=>{request=data;draw();},fail);}
            }else{workout=value;draw();}
        },fail);
    }catch(error){fail(error);}finally{starting=false;}
}
$('joinForm').onsubmit=async event=>{
    event.preventDefault();if(submitting || !workout)return;
    submitting=true;draw();
    try{
        const profile=BadmintonAttendance.profile({name:$('joinName').value,ageGroup:$('joinAge').value,gender:$('joinGender').value,grade:$('joinGrade').value});
        const result=await api.submitAttendance(workout.id,profile);
        // Cache is convenience only; server identity determines the confirmed player link.
        try{if($('rememberJoin').checked)club.storage.setItem('joinProfile',JSON.stringify(profile));else club.storage.removeItem('joinProfile');}catch{}
        request=result;draw();
    }catch(error){fail(error);}finally{submitting=false;$('joinSubmit').disabled=false;}
};
$('joinRetry').onclick=start;
$('forgetJoinProfile').onclick=()=>{club.storage.removeItem('joinProfile');fill(null);for(const id of ['joinName','joinAge','joinGender','joinGrade'])$(id).value='';$('joinStatus').textContent='이 기기의 입력 정보를 지웠습니다. 이미 제출한 신청과 선수 연결은 유지됩니다.';};
window.addEventListener('pagehide',()=>{stopRequest();stopWorkout();});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
await start();

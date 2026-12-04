import api from './firebase.js?v=20261203-google';
const club=window.badmintonClub, $=id=>document.getElementById(id);
$('spectatorLink').href=club.url('view.html');$('registerLink').href=club.url('register.html');$('courtLink').href=club.url('court.html');
$('clubCode').value=club.id;
$('shareUrl').value=club.url('view.html');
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
        $('initializePanel').hidden=true;
        if(access.admin){
            $('clubNameInput').value=name;
            const data=await api.loadAdminData();
            $('initializePanel').hidden=!!data.state;
            $('importLegacyBtn').hidden=club.id!=='gangho';
            message(data.state?'관리자로 연결되었습니다.':'가져올 경기 데이터를 선택해주세요.');
        }else message(access.user?'로그인되었습니다. 현재 클럽의 관리자 지정이 필요합니다.':access.metadata?'관람은 로그인 없이 이용할 수 있습니다.':'클럽 설정이 아직 없습니다. 관리자가 Firebase 설정을 완료해야 합니다.');
    }catch(error){console.error(error);for(const id of ['adminPanel','initializePanel','registerLink','courtLink'])$(id).hidden=true;message($('accountPanel').hidden?'클럽에 연결하지 못했습니다. 인터넷 연결과 Firebase 설정을 확인해주세요.':'로그인은 완료됐습니다. 클럽 설정·관리자 권한과 Firebase 보안 규칙을 확인해주세요.',true);}
}
$('switchClubForm').onsubmit=event=>{event.preventDefault();location.href=club.url('index.html',$('clubCode').value.trim());};
$('googleLoginBtn').onclick=event=>action(event.currentTarget,async()=>{await api.loginWithGoogle();await refresh();});
$('logoutBtn').onclick=event=>action(event.currentTarget,async()=>{await api.logout();location.reload();});
$('importMembersBtn').onclick=event=>action(event.currentTarget,async()=>{if(!confirm('이 기기에 보관된 기존 회원을 추가할까요? 서버에 이미 있는 회원 정보는 유지됩니다.'))return;club.downloadBackup();await api.importLegacyMembers();message('기존 회원 명단을 가져왔습니다.');});
$('renameForm').onsubmit=event=>{event.preventDefault();action(event.submitter,async()=>{await api.renameClub($('clubNameInput').value);await refresh();message('클럽 이름을 저장했습니다.');});};
$('createClubForm').onsubmit=event=>{event.preventDefault();action(event.submitter,async()=>{location.href=await api.createClub($('newClubCode').value.trim(),$('newClubName').value);});};
for(const [id,source] of [['importLocalBtn','local'],['importLegacyBtn','legacy']])$(id).onclick=event=>action(event.currentTarget,async()=>{
    if(!confirm('선택한 데이터를 새 클럽 저장 위치로 복사할까요? 기존 데이터는 그대로 보존됩니다.'))return;
    club.downloadBackup();await api.initializeState(source);location.href=club.url('court.html');
});
window.addEventListener('club-sync-status',event=>{if(event.detail.error)message(event.detail.message,true);});
await refresh();

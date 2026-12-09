import api from './api.js?v=20261209-workout-end';
const club=window.badmintonClub, storage=club.storage, $=id=>document.getElementById(id);
const updatedAtEl=$('viewUpdatedAt'), selector=$('personalPlayer'), enabled=$('personalAlertsEnabled');
function readPreference(key){try{return storage.getItem(key);}catch{return null;}}
function savePreference(key,value){
    try{storage.setItem(key,value);$('personalPreferenceNotice').hidden=true;}
    catch{$('personalPreferenceNotice').hidden=false;}
}
let workoutEnded=false;
let selectedId=readPreference('personalPlayer') || '', previousState=null, currentState=null;
enabled.checked=readPreference('personalAlertsEnabled')==='true';
$('viewHomeLink').href=club.url('index.html');
function playerName(player){return player.name || '이름없음';}
function renderPlayerList(container,players){
    container.replaceChildren();if(!players.length){container.textContent='없음';return;}
    players.forEach(player=>{const div=document.createElement('div');div.textContent=playerName(player);container.append(div);});
}
function renderCourts(container,state){
    container.replaceChildren();$('viewCourtJump').replaceChildren();
    for(let courtNo=1;courtNo<=BadmintonState.courtCount(state);courtNo++){
        const court=document.createElement('article'),title=document.createElement('h3');
        court.id=`view-court-${courtNo}`;court.className='spectator-court';
        title.textContent=`${courtNo}번 코트${state.activeCourts?.[courtNo]===false?' · 비활성':''}`;court.append(title);
        for(const prefix of ['currentCourt','nextCourt']){
            const panel=document.createElement('section');panel.className=prefix==='currentCourt'?'current-game':'next-game';
            const heading=document.createElement('h4');heading.textContent=prefix==='currentCourt'?'현재 경기':'다음 경기';panel.append(heading);
            for(const team of ['A','B']){
                if(team==='B'){const vs=document.createElement('div');vs.textContent='VS';vs.className='spectator-vs';panel.append(vs);}
                const row=document.createElement('div');row.className='spectator-team';
                const list=state.players.filter(p=>p.assignedTo===`${prefix}${courtNo}${team}`).sort((a,b)=>(a.assignedOrder||0)-(b.assignedOrder||0));
                if(!list.length)row.textContent='배정 대기';
                list.forEach(p=>{const name=document.createElement('span');name.textContent=playerName(p);row.append(name);});panel.append(row);
            }court.append(panel);
        }container.append(court);
        const link=document.createElement('a');link.href=`#${court.id}`;link.textContent=`${courtNo}번`;$('viewCourtJump').append(link);
    }
}
function renderPersonal(state){
    const identities=new Map();
    state.players.forEach(p=>{const id=BadmintonState.personId(p);if(id && (!identities.has(id)||!p.isPlaceholder))identities.set(id,p);});
    selector.replaceChildren(new Option('선수를 선택하세요',''));
    for(const [id,p] of [...identities].sort((a,b)=>playerName(a[1]).localeCompare(playerName(b[1]),'ko'))){
        const name=p.isPlaceholder?p.originalPlayer:p.name;selector.add(new Option(name || '이름없음',id));
    }
    if(selectedId && !identities.has(selectedId))selector.add(new Option('선택한 선수 (현재 명단에 없음)',selectedId));
    selector.value=selectedId;
    const areas=BadmintonState.assignment(state,selectedId).split('|').filter(Boolean);
    const descriptions=areas.map(area=>{
        const match=area.match(/^(current|next)Court(\d+)[AB]$/);
        return match?`${match[2]}번 코트 ${match[1]==='current'?'경기 중':'다음 경기'}`:area==='rest'?'휴식':area;
    });
    $('personalAssignment').textContent=workoutEnded?'오늘 운동이 종료되었습니다. 아래에는 마지막 배정이 표시됩니다.':!selectedId?'선수를 선택하면 내 경기 위치가 표시됩니다.':!identities.has(selectedId)?'선택한 선수가 현재 참가 명단에 없습니다.':descriptions.join(' / ') || '대기 중';
}
function banner(messages){
    if(!messages.length)return;
    $('personalAlertText').textContent=messages.join(' ');$('personalAlertBanner').hidden=false;
}
selector.onchange=()=>{selectedId=selector.value;savePreference('personalPlayer',selectedId);previousState=currentState;$('personalAlertBanner').hidden=true;if(currentState)renderPersonal(currentState);};
enabled.onchange=()=>{savePreference('personalAlertsEnabled',String(enabled.checked));previousState=currentState;if(!enabled.checked)$('personalAlertBanner').hidden=true;};
$('dismissPersonalAlert').onclick=()=>{$('personalAlertBanner').hidden=true;};
window.addEventListener('offline',()=>{previousState=null;$('personalAlertBanner').hidden=true;updatedAtEl.textContent='연결이 끊겼습니다. 마지막 수신 화면입니다.';});
window.addEventListener('online',()=>{previousState=null;$('personalAlertBanner').hidden=true;updatedAtEl.textContent='다시 연결하는 중…';});
api.getClubMetadata().then(metadata=>{if(metadata){$('spectatorTitle').textContent=metadata.name+' 경기 현황';document.title=metadata.name+' 경기 현황';}}).catch(()=>{});
const unsubscribe=api.watchMatchStateFromFirebase((state,metadata={})=>{
    if(!state){previousState=null;currentState=null;renderPersonal({players:[]});$('personalAlertBanner').hidden=true;updatedAtEl.textContent='아직 공개된 경기 데이터가 없습니다.';for(const id of ['viewCourtJump','viewCurrentGames','viewNextGames','viewWaitingPlayers','viewRestPlayers'])$(id).replaceChildren();return;}
    state={...state,players:Array.isArray(state.players)?state.players:[]};
    renderCourts($('viewCurrentGames'),state);
    renderPlayerList($('viewWaitingPlayers'),state.players.filter(p=>!p.assignedTo));
    renderPlayerList($('viewRestPlayers'),state.players.filter(p=>p.assignedTo==='rest'));
    renderPersonal(state);currentState=state;
    if(previousState && BadmintonState.assignment(previousState,selectedId)!==BadmintonState.assignment(state,selectedId))$('personalAlertBanner').hidden=true;
    if(metadata.fromCache){$('personalAlertBanner').hidden=true;previousState=null;updatedAtEl.textContent='서버 연결 확인 중 · 마지막 수신 화면';return;}
    if(enabled.checked && !workoutEnded)banner(BadmintonState.personalAlerts(previousState,state,selectedId));
    previousState=state;
    const saved=state.savedAt?new Date(state.savedAt):null;
    updatedAtEl.textContent='실시간 연결 중'+(saved&&!Number.isNaN(saved.valueOf())?` · ${saved.toLocaleTimeString('ko-KR')}`:'');
},error=>{console.error(error);previousState=null;$('personalAlertBanner').hidden=true;updatedAtEl.textContent='경기 정보를 불러오지 못했습니다. 연결과 클럽 주소를 확인하고 새로고침해주세요.';});
window.addEventListener('pagehide',()=>unsubscribe(),{once:true});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});

const stopWorkout=api.watchWorkout(workout=>{
    workoutEnded=!!workout?.ended;
    $('viewWorkoutStatus').textContent=workout?`${workout.date} · ${workout.name} · ${workoutEnded?'오늘 운동이 종료되었습니다. 마지막 경기 기록입니다.':'운동 진행 중'}`:'';
    if(workoutEnded){$('personalAlertBanner').hidden=true;previousState=null;}
    if(currentState)renderPersonal(currentState);
},()=>{$('viewWorkoutStatus').textContent='운동 상태를 확인하지 못했습니다. 연결 후 새로고침해주세요.';});
window.addEventListener('pagehide',()=>stopWorkout(),{once:true});

const courtCount = BadmintonState.courtCount(window.clubInitialState);
const courtCards=document.getElementById('courtCards');
for(let no=1;no<=courtCount;no++){
 const card=document.createElement('section');card.className='court-pair';card.id=`court-${no}`;
 card.innerHTML=`<h2 class="court-pair-heading">${no}번 코트 <button class="call-court-btn icon-call-btn" data-court="${no}" type="button" aria-label="${no}번 코트 호출">🔊</button><button class="court-active-btn" data-court="${no}" type="button">활성</button></h2>
 <div class="badminton-court"><h3 class="game-phase">현재 경기</h3><div class="court-field"><div id="currentCourt${no}A" class="assignable-area court-team-area"></div><div class="vs-label">VS</div><div id="currentCourt${no}B" class="assignable-area court-team-area"></div></div><button class="finish-game-btn" data-court="${no}" type="button">경기 종료 / 다음 경기 시작</button></div>
 <div class="badminton-court next-court"><h3 class="game-phase">다음 경기</h3><div class="court-field"><div id="nextCourt${no}A" class="assignable-area court-team-area"></div><div class="vs-label">VS</div><div id="nextCourt${no}B" class="assignable-area court-team-area"></div></div></div>`;
 courtCards.append(card);
 const jump=document.createElement('a');jump.href=`#court-${no}`;jump.textContent=`${no}번`;document.getElementById('courtJump').append(jump);
}
const clubStorage = window.badmintonClub.storage;
const waitingPlayers = document.getElementById('waitingPlayers');
const restPlayers = document.getElementById('restPlayers');
const assignableAreas = document.querySelectorAll('.assignable-area');
const finishButtons = document.querySelectorAll('.finish-game-btn');
const callCourtButtons = document.querySelectorAll('.call-court-btn');
const courtActiveButtons = document.querySelectorAll('.court-active-btn');
const waitingBox = document.querySelector('.waiting-box');
const restBox = document.querySelector('.rest-box');
const restLabel = document.querySelector('.rest-label');
const createPlaceholderBtn = document.getElementById('createPlaceholderBtn');
const resetWorkoutBtn = document.getElementById('resetWorkoutBtn');
const editPlayersBtn = document.getElementById('editPlayersBtn');
const clearNextGamesBtn = document.getElementById('clearNextGamesBtn');
const autoAssignBtn = document.getElementById('autoAssignBtn');
const showStatsBtn = document.getElementById('showStatsBtn');
const autoAssignModal = document.getElementById('autoAssignModal');
const autoAssignEmptyBtn = document.getElementById('autoAssignEmptyBtn');
const autoAssignAllBtn = document.getElementById('autoAssignAllBtn');
const autoAssignCancelBtn = document.getElementById('autoAssignCancelBtn');
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const selectedCountBox = document.getElementById('selectedCountBox');

const COURT_STATE_KEY = 'ganghoCourtState';
const COURT_ACTIVE_KEY = 'ganghoActiveCourts';
const savedPlayers = clubStorage.getItem('selectedPlayers');
let players = savedPlayers ? JSON.parse(savedPlayers) : [];
let activeCourts = JSON.parse(clubStorage.getItem(COURT_ACTIVE_KEY)) || {
    1: true,
    2: true,
    3: true,
    4: true
};

// Each court entry has its own identity, including copies of the same person.
function newPlayerId() {
    return crypto.randomUUID();
}

function ensurePlayerIds() {
    const used = new Set();
    players.forEach(player => {
        if (!player.id || used.has(player.id)) player.id = newPlayerId();
        used.add(player.id);
    });
    players.filter(player => player.isPlaceholder).forEach(player => {
        if (!player.originalPlayerId) {
            const original = players.find(candidate =>
                !candidate.isPlaceholder && candidate.name === player.originalPlayer);
            if (original) player.originalPlayerId = original.id;
        }
    });
}

function removeWaitingCopy(id) {
    let player = players.find(candidate => candidate.id === id);
    if (!player || !player.isPlaceholder || player.assignedTo) return false;
    if (!confirm(`${player.name} 복사본만 삭제할까요?\n원본 선수, 회원 명단, 경기 수는 유지됩니다.`)) return false;
    // Recheck after confirmation; never delete a now-assigned entry.
    player = players.find(candidate => candidate.id === id);
    if (!player || !player.isPlaceholder || player.assignedTo) return false;
    saveUndoState();
    players = players.filter(candidate => candidate.id !== id);
    selectedPlayers = selectedPlayers.filter(candidate => candidate.id !== id);
    selectedPlayer = selectedPlayers[selectedPlayers.length - 1] || null;
    renderAll();
    return true;
}

function bindWaitingCopyRemoval(button, player) {
    if (!player.isPlaceholder) return;
    let timer = null;
    let origin = null;
    let suppressClick = false;
    const cancel = () => {
        clearTimeout(timer);
        timer = null;
        origin = null;
    };
    button.classList.add('removable-waiting-copy');
    button.title = '길게 누르거나 Delete 키로 이 복사본만 삭제';
    button.addEventListener('pointerdown', event => {
        cancel();
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        origin = { x: event.clientX, y: event.clientY };
        timer = setTimeout(() => {
            cancel();
            if (!button.isConnected) return;
            suppressClick = true;
            removeWaitingCopy(player.id);
        }, 800);
    });
    button.addEventListener('pointermove', event => {
        if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) cancel();
    });
    ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture', 'blur'].forEach(type =>
        button.addEventListener(type, cancel));
    button.addEventListener('contextmenu', event => {
        event.preventDefault();
    });
    button.addEventListener('click', event => {
        if (!suppressClick) return;
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    button.addEventListener('keydown', event => {
        if (event.key !== 'Delete' || event.repeat) return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
        removeWaitingCopy(player.id);
    });
}

function saveActiveCourts() {
    clubStorage.setItem(COURT_ACTIVE_KEY, JSON.stringify(activeCourts));
}

function isCourtActive(courtNo) {
    return activeCourts[courtNo] !== false;
}

function getCourtNoFromAreaId(areaId) {
    const match = areaId.match(/Court(\d+)/);
    return match ? match[1] : null;
}
function saveCourtState() {
    clubStorage.setItem(COURT_STATE_KEY, JSON.stringify(players));
    clubStorage.setItem('selectedPlayers', JSON.stringify(players.filter(player => !player.isPlaceholder)));
}
let firebaseSaveTimer = null;

function getMatchStateForFirebase() {
    return {
        courtCount,
        players: JSON.parse(JSON.stringify(players)),
        activeCourts: JSON.parse(JSON.stringify(activeCourts)),
        call: JSON.parse(clubStorage.getItem('lastCourtCall') || 'null'),
        savedAt: new Date().toISOString()
    };
}

function saveMatchStateToFirebaseSafely() {
    if (!window.ganghoFirebase || !window.ganghoFirebase.saveMatchStateToFirebase) {
        return;
    }

    if (firebaseSaveTimer) {
        clearTimeout(firebaseSaveTimer);
    }

    firebaseSaveTimer = setTimeout(() => {
        window.ganghoFirebase
            .saveMatchStateToFirebase(getMatchStateForFirebase())
            .catch((error) => {
                console.error('Firebase 저장 중 오류가 발생했습니다.', error);
            });
    }, 300);
}
function loadCourtState() {
    const savedCourtState = clubStorage.getItem(COURT_STATE_KEY);

    if (!savedCourtState) {
        return;
    }

    try {
        const savedCourtPlayers = JSON.parse(savedCourtState);
        const currentSelectedPlayers = players;
        const mergedPlayers = [...savedCourtPlayers];

        currentSelectedPlayers.forEach((currentPlayer) => {
            const alreadyInSavedState = mergedPlayers.some(savedPlayer => {
                const savedRealName = savedPlayer.isPlaceholder ? savedPlayer.originalPlayer : savedPlayer.name;
                return savedRealName === currentPlayer.name;
            });

            if (!alreadyInSavedState) {
                mergedPlayers.push({
                    ...currentPlayer,
                    assignedTo: null,
                    assignedOrder: null,
                    gamesPlayed: currentPlayer.gamesPlayed || 0
                });
            }
        });

        // Registration profile changes must survive restoration of an existing court.
        mergedPlayers.forEach(player => {
            const name = player.isPlaceholder ? player.originalPlayer : player.name;
            const profile = currentSelectedPlayers.find(candidate => candidate.name === name);
            if (profile) for (const field of ['grade', 'gender', 'ageGroup']) {
                if (profile[field] !== undefined) player[field] = profile[field];
            }
        });
        players = mergedPlayers;
    } catch (error) {
        console.error('코트 상태를 불러오는 중 오류가 발생했습니다.', error);
    }
}

let selectedPlayer = null;
let selectedPlayers = [];

function isPlayerSelected(player) {
    return selectedPlayers.some(selected => selected.id === player.id);
}

function toggleSelectedPlayer(player) {
    const selectedIndex = selectedPlayers.findIndex(selected => selected.id === player.id);

    if (selectedIndex === -1) {
        selectedPlayers.push(player);
        selectedPlayer = player;
    } else {
        selectedPlayers.splice(selectedIndex, 1);
        selectedPlayer = selectedPlayers[selectedPlayers.length - 1] || null;
    }
}

function clearSelectedPlayers() {
    selectedPlayers = [];
    selectedPlayer = null;
}
let undoHistory = [];
let redoHistory = [];
let pendingSpeechTimeout = null;
const MAX_UNDO_HISTORY = 20;

function getCurrentState() {
    return {
        courtCount,
        players: JSON.parse(JSON.stringify(players)),
        activeCourts: JSON.parse(JSON.stringify(activeCourts)),
        assignmentCounter
    };
}

function stopPendingSpeech() {
    if (pendingSpeechTimeout) {
        clearTimeout(pendingSpeechTimeout);
        pendingSpeechTimeout = null;
    }

    if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
    }
}

function saveUndoState() {
    undoHistory.push(getCurrentState());
    redoHistory = [];

    if (undoHistory.length > MAX_UNDO_HISTORY) {
        undoHistory.shift();
    }
}

function restoreUndoState() {
    if (undoHistory.length === 0) {
        alert('되돌릴 작업이 없습니다.');
        return;
    }

    stopPendingSpeech();

    redoHistory.push(getCurrentState());

    const previousState = undoHistory.pop();

    players = JSON.parse(JSON.stringify(previousState.players));
    activeCourts = JSON.parse(JSON.stringify(previousState.activeCourts || activeCourts));
    assignmentCounter = previousState.assignmentCounter;
    clearSelectedPlayers();
    renderAll();
}

function restoreRedoState() {
    if (redoHistory.length === 0) {
        alert('다시 실행할 작업이 없습니다.');
        return;
    }

    stopPendingSpeech();

    undoHistory.push(getCurrentState());

    if (undoHistory.length > MAX_UNDO_HISTORY) {
        undoHistory.shift();
    }

    const nextState = redoHistory.pop();

    players = JSON.parse(JSON.stringify(nextState.players));
activeCourts = JSON.parse(JSON.stringify(nextState.activeCourts || activeCourts));
assignmentCounter = nextState.assignmentCounter;
    clearSelectedPlayers();
    renderAll();
}
let assignmentCounter = 0;

function getPlayerDisplayName(player) {
    const gamesPlayed = player.gamesPlayed || 0;
    return `${player.name}${player.grade ? ' · ' + player.grade : ''} (${gamesPlayed})`;
}

function getLowestWaitingGameCount() {
    const waitingRealPlayers = players.filter(player => !player.assignedTo && !player.isPlaceholder);

    if (waitingRealPlayers.length === 0) {
        return null;
    }

    return Math.min(...waitingRealPlayers.map(player => player.gamesPlayed || 0));
}

function createPlayerButton(player) {
    const playerBtn = document.createElement('button');
    playerBtn.type = 'button';
    playerBtn.className = 'court-player-btn';
    bindWaitingCopyRemoval(playerBtn, player);
    playerBtn.textContent = getPlayerDisplayName(player);

    if (isPlayerSelected(player)) {
        playerBtn.classList.add('selected-player');
    }

    const lowestWaitingGameCount = getLowestWaitingGameCount();

    if (!player.isPlaceholder && lowestWaitingGameCount !== null && (player.gamesPlayed || 0) === lowestWaitingGameCount) {
        playerBtn.classList.add('low-game-player');
    }

    playerBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleSelectedPlayer(player);
        renderAll();
    });

    return playerBtn;
}

function renderWaitingPlayers() {
    waitingPlayers.innerHTML = '';

    const waitingPlayerList = players
        .filter(player => !player.assignedTo)
        .sort((a, b) => {
            const gameDiff = (a.gamesPlayed || 0) - (b.gamesPlayed || 0);

            if (gameDiff !== 0) {
                return gameDiff;
            }

            return a.name.localeCompare(b.name, 'ko');
        });

    waitingPlayerList.forEach((player) => {
        const playerBtn = createPlayerButton(player);
        waitingPlayers.appendChild(playerBtn);
    });
}

function createAssignedPlayerButton(player) {
    const playerBtn = document.createElement('button');
    playerBtn.type = 'button';
    playerBtn.className = 'court-player-btn assigned-player-btn';
    playerBtn.textContent = getPlayerDisplayName(player);

    if (isPlayerSelected(player)) {
        playerBtn.classList.add('selected-player');
    }

    playerBtn.addEventListener('click', (event) => {
        event.stopPropagation();

        if (selectedPlayers.length === 1 && selectedPlayer && selectedPlayer.id !== player.id) {
            const tempAssignedTo = selectedPlayer.assignedTo;
            const tempAssignedOrder = selectedPlayer.assignedOrder;

            selectedPlayer.assignedTo = player.assignedTo;
            selectedPlayer.assignedOrder = player.assignedOrder;

            player.assignedTo = tempAssignedTo;
            player.assignedOrder = tempAssignedOrder;

            clearSelectedPlayers();
            renderAll();
            return;
        }

        toggleSelectedPlayer(player);
        renderAll();
    });

    return playerBtn;
}
function renderCourtActiveState() {
    courtActiveButtons.forEach((button) => {
        const courtNo = button.dataset.court;
        const active = isCourtActive(courtNo);

        button.textContent = active ? '활성' : '비활성';
        button.classList.toggle('inactive', !active);
    });

    for (let courtNo = 1; courtNo <= courtCount; courtNo++) {
        const currentCourtArea = document.getElementById(`currentCourt${courtNo}A`);
        const nextCourtArea = document.getElementById(`nextCourt${courtNo}A`);
        const currentCourtBox = currentCourtArea ? currentCourtArea.closest('.badminton-court') : null;
        const nextCourtBox = nextCourtArea ? nextCourtArea.closest('.badminton-court') : null;
        const active = isCourtActive(String(courtNo));

        if (currentCourtBox) {
            currentCourtBox.classList.toggle('inactive-court', !active);
        }

        if (nextCourtBox) {
            nextCourtBox.classList.toggle('inactive-court', !active);
        }
    }
}
function renderCourts() {
    assignableAreas.forEach((area) => {
        const courtId = area.id;
        area.innerHTML = '';

        const assignedPlayers = players
            .filter(player => player.assignedTo === courtId)
            .sort((a, b) => (a.assignedOrder || 0) - (b.assignedOrder || 0));

        assignedPlayers.forEach((player) => {
            const playerBtn = createAssignedPlayerButton(player);
            area.appendChild(playerBtn);
        });
    });
}

function renderAll() {
    renderWaitingPlayers();
    renderCourts();
    renderRestPlayers();
    renderCourtActiveState();
    if (selectedCountBox) {
        selectedCountBox.textContent = `선택된 선수 : ${selectedPlayers.length}명`;
    }
    saveActiveCourts();
    saveCourtState();
    saveMatchStateToFirebaseSafely();
}

function renderRestPlayers() {
    restPlayers.innerHTML = '';

    const restingPlayers = players.filter(player => player.assignedTo === 'rest');

    restingPlayers.forEach((player) => {
        const playerBtn = document.createElement('button');
        playerBtn.type = 'button';
        playerBtn.className = 'court-player-btn assigned-player-btn';
        playerBtn.textContent = getPlayerDisplayName(player);

        if (isPlayerSelected(player)) {
            playerBtn.classList.add('selected-player');
        }

        playerBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleSelectedPlayer(player);
            renderAll();
        });

        restPlayers.appendChild(playerBtn);
    });
}

assignableAreas.forEach((area) => {
    area.addEventListener('click', () => {
        saveUndoState();
        const courtNo = getCourtNoFromAreaId(area.id);

if (courtNo && !isCourtActive(courtNo)) {
    alert(`${courtNo}코트는 비활성 상태입니다.`);
    return;
}
        if (selectedPlayers.length === 0) {
            alert('먼저 선수를 선택해주세요.');
            return;
        }

        if (selectedPlayers.length >= 3) {
            const courtBaseId = area.id.slice(0, -1);
            const teamAId = `${courtBaseId}A`;
            const teamBId = `${courtBaseId}B`;

            const teamAPlayers = players.filter(player => player.assignedTo === teamAId);
            const teamBPlayers = players.filter(player => player.assignedTo === teamBId);

            const teamAAvailableSlots = 2 - teamAPlayers.length;
            const teamBAvailableSlots = 2 - teamBPlayers.length;
            const totalAvailableSlots = teamAAvailableSlots + teamBAvailableSlots;

            if (totalAvailableSlots <= 0) {
                alert('이 코트에는 더 이상 선수를 배정할 수 없습니다.');
                return;
            }

            const playersToAssign = selectedPlayers.slice(0, totalAvailableSlots);
            const playersForTeamA = playersToAssign.slice(0, teamAAvailableSlots);
            const playersForTeamB = playersToAssign.slice(teamAAvailableSlots, teamAAvailableSlots + teamBAvailableSlots);

            playersForTeamA.forEach((player) => {
                player.assignedTo = teamAId;

                if (!player.assignedOrder) {
                    player.assignedOrder = ++assignmentCounter;
                }
            });

            playersForTeamB.forEach((player) => {
                player.assignedTo = teamBId;

                if (!player.assignedOrder) {
                    player.assignedOrder = ++assignmentCounter;
                }
            });

            clearSelectedPlayers();
            renderAll();
            return;
        }

        const assignedPlayers = players.filter(player => player.assignedTo === area.id);
        const availableSlots = 2 - assignedPlayers.length;

        if (availableSlots <= 0) {
            alert('한 팀에는 최대 2명까지만 배정할 수 있습니다.');
            return;
        }

        const playersToAssign = selectedPlayers.slice(0, availableSlots);

        playersToAssign.forEach((player) => {
            player.assignedTo = area.id;

            if (!player.assignedOrder) {
                player.assignedOrder = ++assignmentCounter;
            }
        });

        clearSelectedPlayers();
        renderAll();
    });
});

restPlayers.addEventListener('click', () => {
    saveUndoState();
    if (selectedPlayers.length === 0) {
        return;
    }

    selectedPlayers.forEach((player) => {
        player.assignedTo = 'rest';
        player.assignedOrder = null;
    });

    clearSelectedPlayers();
    renderAll();
});

function moveSelectedPlayerToRest() {
    if (selectedPlayers.length === 0) {
        return;
    }
    saveUndoState();

    selectedPlayers.forEach((player) => {
        player.assignedTo = 'rest';
        player.assignedOrder = null;
    });

    clearSelectedPlayers();
    renderAll();
}

if (restBox) {
    restBox.addEventListener('click', () => {
        moveSelectedPlayerToRest();
    });
}

if (restLabel) {
    restLabel.addEventListener('click', () => {
        moveSelectedPlayerToRest();
    });
}

waitingPlayers.addEventListener('click', () => {
    saveUndoState();
    if (selectedPlayers.length === 0) {
        return;
    }

    selectedPlayers.forEach((player) => {
        player.assignedTo = null;
        player.assignedOrder = null;
    });

    clearSelectedPlayers();
    renderAll();
});

if (waitingBox) {
    waitingBox.addEventListener('click', () => {
        saveUndoState();
        if (selectedPlayers.length === 0) {
            return;
        }

        selectedPlayers.forEach((player) => {
            player.assignedTo = null;
            player.assignedOrder = null;
        });

        clearSelectedPlayers();
        renderAll();
    });
}


if (createPlaceholderBtn) {
    createPlaceholderBtn.addEventListener('click', () => {
        saveUndoState();
        if (!selectedPlayer) {
            alert('현재 경기 중인 선수를 먼저 선택해주세요.');
            return;
        }

        if (!selectedPlayer.assignedTo || !selectedPlayer.assignedTo.startsWith('currentCourt')) {
            alert('현재 경기 코트에 배정된 선수만 복사할 수 있습니다.');
            return;
        }

        const placeholderName = `${selectedPlayer.name}(경기중)`;

        const alreadyExists = players.some(player => player.isPlaceholder && player.originalPlayerId === (selectedPlayer.originalPlayerId || selectedPlayer.id));

        if (alreadyExists) {
            alert('이미 생성된 경기중 선수가 있습니다.');
            return;
        }

        players.push({
            id: newPlayerId(),
            originalPlayerId: selectedPlayer.originalPlayerId || selectedPlayer.id,
            ageGroup: selectedPlayer.ageGroup || '',
            grade: selectedPlayer.grade || '',
            gender: selectedPlayer.gender || '',
            name: placeholderName,
            isPlaceholder: true,
            originalPlayer: selectedPlayer.name,
            gamesPlayed: selectedPlayer.gamesPlayed || 0,
            assignedTo: null,
            assignedOrder: null
        });

        clearSelectedPlayers();
        renderAll();
    });
}


if (editPlayersBtn) {
    editPlayersBtn.addEventListener('click', async () => {
        clearTimeout(firebaseSaveTimer);
        try {
            await window.ganghoFirebase.saveMatchStateToFirebase(getMatchStateForFirebase());
            await window.ganghoFirebase.flush();
            location.href = window.badmintonClub.url('register.html');
        } catch (error) { alert('저장을 완료하지 못했습니다. 백업을 받은 뒤 새로고침해주세요.'); }
    });
}


function showGameStats() {
    const realPlayers = players.filter(player => !player.isPlaceholder);

    if (realPlayers.length === 0) {
        alert('통계에 표시할 선수가 없습니다.');
        return;
    }

    const sortedPlayers = [...realPlayers]
        .sort((a, b) => {
            const gameDiff = (b.gamesPlayed || 0) - (a.gamesPlayed || 0);

            if (gameDiff !== 0) {
                return gameDiff;
            }

            return a.name.localeCompare(b.name, 'ko');
        });

    const totalPlayerGames = sortedPlayers.reduce((sum, player) => sum + (player.gamesPlayed || 0), 0);
    const estimatedGames = Math.floor(totalPlayerGames / 4);

    const statLines = sortedPlayers.map((player, index) => {
        return `${index + 1}. ${player.name} - ${player.gamesPlayed || 0}경기`;
    });

    const message = [
        '📊 오늘 경기 통계',
        '',
        `참가자: ${realPlayers.length}명`,
        `완료 경기: ${estimatedGames}경기`,
        '',
        ...statLines
    ].join('\n');

    alert(message);
}

if (showStatsBtn) {
    showStatsBtn.addEventListener('click', () => {
        showGameStats();
    });
}



function shufflePlayers(playerList) {
    const shuffled = [...playerList];

    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled;
}

function getAutoAssignWaitingPlayers() {
    const waitingPlayerList = players.filter(player => !player.assignedTo);
    const groupedByGames = new Map();

    waitingPlayerList.forEach((player) => {
        const gamesPlayed = player.gamesPlayed || 0;

        if (!groupedByGames.has(gamesPlayed)) {
            groupedByGames.set(gamesPlayed, []);
        }

        groupedByGames.get(gamesPlayed).push(player);
    });

    return [...groupedByGames.keys()]
        .sort((a, b) => a - b)
        .flatMap(gameCount => shufflePlayers(groupedByGames.get(gameCount)));
}

function isNextCourtEmpty(courtNo) {
    return !players.some(player =>
        player.assignedTo === `nextCourt${courtNo}A` ||
        player.assignedTo === `nextCourt${courtNo}B`
    );
}

function clearNextCourtsForAutoAssign() {
    players.forEach((player) => {
        if (player.assignedTo && player.assignedTo.startsWith('nextCourt')) {
            player.assignedTo = null;
            player.assignedOrder = null;
        }
    });
}

function getAutoAssignTargetCourts(onlyEmptyCourts) {
    const targetCourts = [];

    for (let courtNo = 1; courtNo <= courtCount; courtNo++) {
        if (!isCourtActive(String(courtNo))) {
            continue;
        }

        if (onlyEmptyCourts && !isNextCourtEmpty(courtNo)) {
            continue;
        }

        targetCourts.push(courtNo);
    }

    return targetCourts;
}

function assignFourPlayersToNextCourt(courtNo, courtPlayers) {
    courtPlayers.forEach((player, index) => {
        player.assignedTo = index < 2 ? `nextCourt${courtNo}A` : `nextCourt${courtNo}B`;
        player.assignedOrder = index < 2 ? index + 1 : index - 1;
    });
}

function autoAssignNextGames(onlyEmptyCourts) {
    const targetCourts = getAutoAssignTargetCourts(onlyEmptyCourts);
    if (!targetCourts.length) {
        alert('자동 배정할 활성 빈 코트가 없습니다.');
        return;
    }
    const isNext = player => player.assignedTo && player.assignedTo.startsWith('nextCourt');
    const candidates = players.filter(player => !player.assignedTo || (!onlyEmptyCourts && isNext(player)));
    const reserved = onlyEmptyCourts ? players.filter(isNext).map(BadmintonMatching.personKey) : [];
    const gradeGap = Number(document.getElementById('matchGradeGap').value);
    const type = document.getElementById('matchType').value;
    const groups = BadmintonMatching.plan(candidates, targetCourts.length, {gradeGap, type, reserved});
    if (!groups.length) {
        alert('급수·성별 조건에 맞는 선수가 부족합니다. 선수 정보를 확인하거나 조건을 변경해주세요. 기존 배정은 유지됩니다.');
        return;
    }
    if (!onlyEmptyCourts && !confirm(`다음 경기 배정을 ${groups.length}개 코트로 다시 구성할까요? 조건에 맞지 않는 선수는 대기로 돌아갑니다.`)) return;
    saveUndoState();
    if (!onlyEmptyCourts) clearNextCourtsForAutoAssign();
    groups.forEach((group, index) => assignFourPlayersToNextCourt(targetCourts[index], group));
    clearSelectedPlayers();
    renderAll();
    if (groups.length < targetCourts.length) alert(`조건에 맞는 ${groups.length}개 코트만 배정했습니다. 나머지 선수는 대기합니다.`);
}

if (autoAssignBtn) {
    autoAssignBtn.addEventListener('click', () => {
        autoAssignModal.classList.remove('hidden');
    });
}
if (autoAssignEmptyBtn) {
    autoAssignEmptyBtn.addEventListener('click', () => {
        autoAssignModal.classList.add('hidden');
        autoAssignNextGames(true);
    });
}

if (autoAssignAllBtn) {
    autoAssignAllBtn.addEventListener('click', () => {
        autoAssignModal.classList.add('hidden');
        autoAssignNextGames(false);
    });
}

if (autoAssignCancelBtn) {
    autoAssignCancelBtn.addEventListener('click', () => {
        autoAssignModal.classList.add('hidden');
    });
}
if (clearNextGamesBtn) {
    clearNextGamesBtn.addEventListener('click', () => {
        saveUndoState();
        const confirmClear = confirm('다음 경기 배정을 모두 초기화할까요?');

        if (!confirmClear) {
            return;
        }

        players.forEach((player) => {
            if (player.assignedTo && player.assignedTo.startsWith('nextCourt')) {
                player.assignedTo = null;
                player.assignedOrder = null;
            }
        });

        clearSelectedPlayers();
        renderAll();
    });
}
courtActiveButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        saveUndoState();

        const courtNo = button.dataset.court;
        const willBeActive = !isCourtActive(courtNo);

        if (!willBeActive) {
            const confirmInactive = confirm(`${courtNo}코트를 비활성화할까요? 해당 코트의 현재/다음 경기 선수는 대기칸으로 이동합니다.`);

            if (!confirmInactive) {
                return;
            }

            players.forEach((player) => {
                if (player.assignedTo === `currentCourt${courtNo}A` ||
                    player.assignedTo === `currentCourt${courtNo}B` ||
                    player.assignedTo === `nextCourt${courtNo}A` ||
                    player.assignedTo === `nextCourt${courtNo}B`) {
                    player.assignedTo = null;
                    player.assignedOrder = null;
                }
            });
        }

        activeCourts[courtNo] = willBeActive;
        clearSelectedPlayers();
        renderAll();
    });
});
if (resetWorkoutBtn) {
    resetWorkoutBtn.addEventListener('click', async () => {
        const confirmReset = confirm('새 운동을 시작할까요? 현재 코트 배정과 경기 수가 모두 초기화됩니다.');

        if (!confirmReset) {
            return;
        }

        clearTimeout(firebaseSaveTimer);
        const previousState = getCurrentState();
        const previousCall = clubStorage.getItem('lastCourtCall');
        players = [];
        activeCourts = BadmintonState.activeCourts(courtCount);
        clearSelectedPlayers(); assignmentCounter=0;
        clubStorage.setItem('lastCourtCall', 'null');
        try {
            await window.ganghoFirebase.saveMatchStateToFirebase(getMatchStateForFirebase());
            saveCourtState(); saveActiveCourts();
            location.href = window.badmintonClub.url('register.html');
        } catch(error) {
            players=previousState.players;activeCourts=previousState.activeCourts;assignmentCounter=previousState.assignmentCounter;
            clubStorage.setItem('lastCourtCall', previousCall || 'null');
            alert('새 운동을 저장하지 못했습니다. 기존 기록을 유지합니다.');
        }
    });
}

function getCourtPlayerNames(courtNo) {
    const teamAPlayers = players
        .filter(player => player.assignedTo === `currentCourt${courtNo}A`)
        .sort((a, b) => (a.assignedOrder || 0) - (b.assignedOrder || 0));

    const teamBPlayers = players
        .filter(player => player.assignedTo === `currentCourt${courtNo}B`)
        .sort((a, b) => (a.assignedOrder || 0) - (b.assignedOrder || 0));

    return [...teamAPlayers, ...teamBPlayers]
        .map(player => player.isPlaceholder ? player.originalPlayer : player.name);
}

function speakCourtPlayers(courtNo) {
    const courtPlayerNames = getCourtPlayerNames(courtNo);

    if (courtPlayerNames.length === 0) {
        alert(`${courtNo}코트에 배정된 선수가 없습니다.`);
        return;
    }

    const playerCallText = courtPlayerNames
        .map(name => `${name}님.`)
        .join(' ');

    const message = `${playerCallText} ${courtNo}번 코트로 입장해주세요.`;
    const playerIds = [...new Set(players.filter(player =>
        player.assignedTo === `currentCourt${courtNo}A` || player.assignedTo === `currentCourt${courtNo}B`
    ).map(player => player.originalPlayerId || player.id))];
    clubStorage.setItem('lastCourtCall', JSON.stringify({id:crypto.randomUUID(),courtNo:String(courtNo),playerIds,at:new Date().toISOString()}));
    saveMatchStateToFirebaseSafely();

    if (!window.speechSynthesis) {
        alert(message);
        return;
    }

    const speech = new SpeechSynthesisUtterance(message);
    speech.lang = 'ko-KR';
    speech.rate = 0.8;
    speech.pitch = 1;
    speech.volume = 1;

    window.speechSynthesis.speak(speech);
}

callCourtButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        const courtNo = button.dataset.court;
        speakCourtPlayers(courtNo);
    });
});

finishButtons.forEach((button) => {
    button.addEventListener('click', () => {
        saveUndoState();
        const courtNo = button.dataset.court;
        if (!isCourtActive(courtNo)) {
        alert(`${courtNo}코트는 비활성 상태입니다.`);
        return;
}
        const replacedCurrentPlayerNames = new Set();
        const endedGameCounts = new Map();

        ['A', 'B'].forEach((team) => {
            players.forEach((player) => {
                if (player.assignedTo === `nextCourt${courtNo}${team}` && player.isPlaceholder) {
                    replacedCurrentPlayerNames.add(player.originalPlayer);
                }
            });
        });

        ['A', 'B'].forEach((team) => {
            players.forEach((player) => {
                if (player.assignedTo === `currentCourt${courtNo}${team}`) {
                    player.gamesPlayed = (player.gamesPlayed || 0) + 1;
                    endedGameCounts.set(player.name, player.gamesPlayed);
                    player.assignedTo = null;
                    player.assignedOrder = null;
                }
            });
        });

        ['A', 'B'].forEach((team) => {
            let promotedOrder = 1;

            players.forEach((player) => {
                if (player.assignedTo === `nextCourt${courtNo}${team}`) {
                    if (player.isPlaceholder) {
                        const originalName = player.originalPlayer;
                        player.name = originalName;
                        player.isPlaceholder = false;

                        if (endedGameCounts.has(originalName)) {
                            player.gamesPlayed = endedGameCounts.get(originalName);
                        }
                    }

                    player.assignedTo = `currentCourt${courtNo}${team}`;
                    player.assignedOrder = promotedOrder++;
                }
            });
        });

        players = players.filter((player) => {
            return !(replacedCurrentPlayerNames.has(player.name) && !player.assignedTo);
        });

        renderAll();

        if (pendingSpeechTimeout) {
            clearTimeout(pendingSpeechTimeout);
        }

        pendingSpeechTimeout = setTimeout(() => {
            pendingSpeechTimeout = null;
            speakCourtPlayers(courtNo);
        }, 100);
    });
});

if (undoBtn) {
    undoBtn.addEventListener('click', () => {
        restoreUndoState();
    });
}

if (redoBtn) {
    redoBtn.addEventListener('click', () => {
        restoreRedoState();
    });
}

loadCourtState();
ensurePlayerIds();
renderAll();

setTimeout(() => {
    saveMatchStateToFirebaseSafely();
}, 1000);

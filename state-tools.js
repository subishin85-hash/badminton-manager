(function(root) {
    const clone = value => JSON.parse(JSON.stringify(value));
    function mergeParticipants(courtPlayers, selected) {
        const result = clone(courtPlayers);
        selected.filter(p=>!p.isPlaceholder).forEach(profile=>{
            const originals = result.filter(p=>!p.isPlaceholder && (p.id && profile.id ? p.id===profile.id : p.name===profile.name));
            if (!originals.length) result.push({...profile, assignedTo:null, assignedOrder:null});
            result.filter(p=>originals.includes(p) || p.isPlaceholder && (
                p.originalPlayerId && profile.id ? p.originalPlayerId===profile.id : p.originalPlayer===profile.name
            )).forEach(p=>{
                for(const field of ['grade','gender','ageGroup']) if(profile[field]!==undefined) p[field]=profile[field];
            });
        });
        return result;
    }
    function normalizePlayers(input) {
        const players=clone(input || []), used=new Set();
        players.forEach(p=>{if(!p.id || used.has(p.id)) p.id=crypto.randomUUID();used.add(p.id);});
        players.filter(p=>p.isPlaceholder).forEach(p=>{
            if(!p.originalPlayerId){const original=players.find(o=>!o.isPlaceholder&&o.name===p.originalPlayer);if(original)p.originalPlayerId=original.id;}
        });
        return players;
    }
    const personId = p => p.originalPlayerId || p.id;
    function assignment(state, id) {
        const matching = (state?.players || []).filter(p=>personId(p)===id);
        const areas=[...new Set(matching.map(p=>p.assignedTo).filter(Boolean))];
        return areas.sort().join('|');
    }
    function personalAlerts(previous, state, id) {
        if(!previous || !id) return [];
        const alerts=[];
        const before=assignment(previous,id), after=assignment(state,id);
        if(before!==after){
            const current=after.match(/currentCourt(\d+)/), next=after.match(/nextCourt(\d+)/);
            if(current && !new RegExp(`(?:^|\\|)currentCourt${current[1]}[AB](?:\\||$)`).test(before)) alerts.push(`${current[1]}번 코트 경기 차례입니다.`);
            else if(next && !new RegExp(`(?:^|\\|)nextCourt${next[1]}[AB](?:\\||$)`).test(before)) alerts.push(`${next[1]}번 코트 다음 경기에 배정되었습니다.`);
        }
        if(state.call?.id && state.call.id!==previous.call?.id && state.call.playerIds?.includes(id)) alerts.push(`${state.call.courtNo}번 코트에서 호출했습니다. 입장해주세요.`);
        return [...new Set(alerts)];
    }
    function courtCount(state) { const n=state?.courtCount; return Number.isInteger(n)&&n>=1&&n<=10?n:4; }
    function activeCourts(count) { return Object.fromEntries(Array.from({length:count},(_,i)=>[i+1,true])); }
    function hasDuplicateCourtAssignments(players) {
        const occupied=new Set();
        for(const player of players){
            const phase=String(player.assignedTo || '').match(/^(current|next)Court\d+[AB]$/)?.[1];
            if(!phase)continue;
            const key=phase+':'+personId(player);
            if(occupied.has(key))return true;
            occupied.add(key);
        }
        return false;
    }
    function finishWorkoutPlayers(input, countCurrent) {
        const players=clone(input || []), counted=new Set();
        if(!countCurrent)return players;
        for(const p of players)if(countCurrent && /^currentCourt\d+[AB]$/.test(p.assignedTo || ''))counted.add(personId(p));
        const totals=new Map();
        for(const p of players)totals.set(personId(p),Math.max(totals.get(personId(p)) || 0,p.gamesPlayed || 0));
        for(const p of players)p.gamesPlayed=(totals.get(personId(p)) || 0)+(counted.has(personId(p))?1:0);
        return players;
    }
    function reopenWorkoutPlayers(input) {
        return clone(input || []).filter(p=>!p.isPlaceholder).map(p=>({...p,assignedTo:null,assignedOrder:null}));
    }
    const api={finishWorkoutPlayers,reopenWorkoutPlayers,courtCount,activeCourts,hasDuplicateCourtAssignments,mergeParticipants,normalizePlayers,personId,assignment,personalAlerts};
    root.BadmintonState=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);

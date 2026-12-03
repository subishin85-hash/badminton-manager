/* Shared registration values and side-effect-free doubles planner. */
(function (root) {
    const grades = ['A', 'B', 'C', 'D', 'E', '초심'];
    const genders = ['남', '여'];
    const personKey = p => p.originalPlayerId || p.originalPlayer || p.id || p.name;
    const gameCount = p => Math.max(0, Number(p.gamesPlayed) || 0);
    function balancedTeams(group, type, random) {
        const partitions = [[0,1,2,3], [0,2,1,3], [0,3,1,2]];
        const options = partitions.filter(indices => type !== 'mixed' ||
            (group[indices[0]].gender !== group[indices[1]].gender &&
             group[indices[2]].gender !== group[indices[3]].gender))
            .map(indices => ({indices, score: Math.abs(
                grades.indexOf(group[indices[0]].grade) + grades.indexOf(group[indices[1]].grade) -
                grades.indexOf(group[indices[2]].grade) - grades.indexOf(group[indices[3]].grade)), tie: random()}))
            .sort((a,b) => a.score - b.score || a.tie - b.tie);
        return options[0].indices.map(i => group[i]);
    }
    function plan(candidates, courtLimit, {gradeGap = 0, type = 'any', reserved = [], random = Math.random} = {}) {
        if (![0,1].includes(gradeGap) || !['any','men','women','mixed'].includes(type)) return [];
        const used = new Set(reserved);
        const ranked = candidates.filter(p => grades.includes(p.grade))
            .map(p => ({player:p,tie:random()}))
            .sort((a,b) => gameCount(a.player)-gameCount(b.player) || a.tie-b.tie);
        const result = [];
        for (let court = 0; court < courtLimit; court++) {
            const choices = [];
            for (let rank = 0; rank < grades.length; rank++) {
                const seen = new Set(used);
                const pool = ranked.map(entry => entry.player).filter(p => {
                    const r = grades.indexOf(p.grade), key = personKey(p);
                    if (r < rank || r > rank + gradeGap || seen.has(key)) return false;
                    if (type === 'men' && p.gender !== '남' || type === 'women' && p.gender !== '여') return false;
                    if (type === 'mixed' && !genders.includes(p.gender)) return false;
                    seen.add(key);return true;
                });
                const group = type === 'mixed'
                    ? [...pool.filter(p=>p.gender==='남').slice(0,2), ...pool.filter(p=>p.gender==='여').slice(0,2)]
                    : pool.slice(0,4);
                if (group.length !== 4 || type === 'mixed' && group.filter(p=>p.gender==='남').length !== 2) continue;
                choices.push({group, score:group.reduce((sum,p)=>sum+gameCount(p),0),tie:random()});
            }
            choices.sort((a,b)=>a.score-b.score || a.tie-b.tie);
            if (!choices.length) break;
            const group = balancedTeams(choices[0].group,type,random);
            group.forEach(p=>used.add(personKey(p)));
            result.push(group);
        }
        return result;
    }
    const api = {grades,genders,personKey,plan};
    root.BadmintonMatching = api;
    if (typeof module !== 'undefined') module.exports = api;
})(globalThis);

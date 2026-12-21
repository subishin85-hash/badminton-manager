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
    // If the first fair choice leaves avoidable gaps, search grade-count
    // combinations before publishing any group. Player identities remain unique.
    function completePlan(ranked, limit, gradeGap, type, reserved, random) {
        const seen=new Set(reserved), mixed=type==='mixed', count=mixed?12:6;
        const buckets=Array.from({length:count},()=>[]);
        for(const {player:p} of ranked){
            const key=personKey(p);if(seen.has(key))continue;
            if(type==='men'&&p.gender!=='남'||type==='women'&&p.gender!=='여'||mixed&&!genders.includes(p.gender))continue;
            seen.add(key);buckets[grades.indexOf(p.grade)*(mixed?2:1)+(mixed&&p.gender==='여'?1:0)].push(p);
        }
        const patterns=[],unique=new Set();
        const add=values=>{const key=values.join(',');if(!unique.has(key)){unique.add(key);patterns.push(values);}};
        for(let rank=0;rank<6;rank++){
            if(mixed){
                const own=Array(count).fill(0);own[rank*2]=2;own[rank*2+1]=2;add(own);
                if(gradeGap&&rank<5)for(let m=0;m<=2;m++)for(let f=0;f<=2;f++){const v=Array(count).fill(0);v[rank*2]=m;v[rank*2+1]=f;v[(rank+1)*2]=2-m;v[(rank+1)*2+1]=2-f;add(v);}
            }else{
                const own=Array(count).fill(0);own[rank]=4;add(own);
                if(gradeGap&&rank<5)for(let n=1;n<=3;n++){const v=Array(count).fill(0);v[rank]=n;v[rank+1]=4-n;add(v);}
            }
        }
        const sizes=buckets.map(b=>b.length),failed=new Set();
        function search(remaining,need){
            if(!need)return [];
            if(remaining.reduce((a,b)=>a+b,0)<need*4)return null;
            const key=remaining.join(',')+':'+need;if(failed.has(key))return null;
            const choices=patterns.filter(v=>v.every((n,i)=>n<=remaining[i])).map(v=>{
                const group=v.flatMap((n,i)=>buckets[i].slice(sizes[i]-remaining[i],sizes[i]-remaining[i]+n));
                return {v,group,score:group.reduce((sum,p)=>sum+gameCount(p),0)};
            }).sort((a,b)=>a.score-b.score);
            for(const choice of choices){const tail=search(remaining.map((n,i)=>n-choice.v[i]),need-1);if(tail)return [balancedTeams(choice.group,type,random),...tail];}
            failed.add(key);return null;
        }
        return search(sizes,limit);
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
        if(result.length<courtLimit){
            const distinct=new Set(ranked.filter(({player:p})=>!reserved.includes(personKey(p))).map(({player:p})=>personKey(p))).size;
            for(let target=Math.min(courtLimit,Math.floor(distinct/4));target>result.length;target--){
                const complete=completePlan(ranked,target,gradeGap,type,reserved,random);if(complete)return complete;
            }
        }
        return result;
    }
    const api = {grades,genders,personKey,plan};
    root.BadmintonMatching = api;
    if (typeof module !== 'undefined') module.exports = api;
})(globalThis);

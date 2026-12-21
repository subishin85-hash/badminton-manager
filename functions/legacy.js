'use strict';
function legacyState(s){
 const players=[];
 for(const p of s.players){
  if(!p.present)continue;
  const current=s.courts.find(c=>c.game?.players.includes(p.id));
  const queued=s.queue.find(g=>g.players.includes(p.id));
  const member={...p,selected:true,isPlaceholder:false,assignedTo:p.rest?'rest':null,assignedOrder:null};
  if(current){const i=current.game.players.indexOf(p.id);member.assignedTo=`currentCourt${current.no}${i<2?'A':'B'}`;member.assignedOrder=i%2;}
  else if(queued){const i=queued.players.indexOf(p.id),no=queued.pinnedCourt || s.queue.indexOf(queued)+1;if(no<=s.courts.length){member.assignedTo=`nextCourt${no}${i<2?'A':'B'}`;member.assignedOrder=i%2;}}
  players.push(member);
 }
 return {players,courtCount:s.courts.length,activeCourts:Object.fromEntries(s.courts.map(c=>[c.no,c.active])),call:null};
}
module.exports={legacyState};

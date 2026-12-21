'use strict';
const Engine=require('./engine.js');
const crypto=require('node:crypto');
// The repository supplies an atomic transaction. Identity is supplied by the
// authenticated server context, never by the command payload.
function createService(repository,{clock=Date.now}={}){
 return {
  async command({clubId,requestId,command},identity){
   if(!identity?.uid)throw new Engine.OperationError('unauthenticated','로그인이 필요합니다.');
   if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(clubId || '') || !/^[a-zA-Z0-9_-]{8,100}$/.test(requestId || ''))throw new Engine.OperationError('invalid-argument','클럽 주소 또는 요청 번호가 올바르지 않습니다.');
   if(!command || JSON.stringify(command).length>50000)throw new Engine.OperationError('invalid-argument','요청이 너무 크거나 올바르지 않습니다.');
   const now=clock();
   return repository.transaction(async tx=>{
    const state=await tx.getState(clubId);
    if(!state)throw new Engine.OperationError('failed-precondition','관리자가 시험 운동을 먼저 시작해야 합니다.');
    const actor=await tx.actor(clubId,identity.uid);
    const key=crypto.createHash('sha256').update(state.sessionId+'|'+identity.uid+'|'+requestId).digest('hex');
    const receipt=await tx.receipt(clubId,key);
    const digest=crypto.createHash('sha256').update(JSON.stringify(command)).digest('hex');
    if(receipt){
     if(receipt.digest!==digest)throw new Engine.OperationError('invalid-argument','같은 요청 번호를 다른 작업에 사용할 수 없습니다.');
     return {state:Engine.publicState(state),result:receipt.result,replayed:true};
    }
    const response=Engine.apply(state,command,{...actor,uid:identity.uid},now);
    if(response.changed)await tx.saveState(clubId,response.state);
    await tx.saveReceipt(clubId,key,{digest,result:response.result,revision:response.state.revision,at:now});
    return {state:Engine.publicState(response.state),result:response.result,replayed:false};
   });
  }
 };
}
module.exports={createService};

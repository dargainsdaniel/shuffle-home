// Shuffle Calc player worker (Claude, 29 Oct 2026). One search at a time; newer start cancels older.
import {buildScenario,searchBestSwaps,PLAYER_ADAPTER_VERSION} from './player.mjs';
let current=0;
self.onmessage=async event=>{
  const msg=event.data||{};
  if(msg.type==='cancel'){current++;return;}
  if(msg.type!=='start')return;
  const id=++current;
  try{
    const scenario=buildScenario(msg.input);
    const result=await searchBestSwaps(scenario,{...msg.options,
      shouldStop:()=>id!==current,
      onProgress:view=>{if(id===current||view.phase==='cancelled')self.postMessage({type:'progress',requestId:msg.requestId,view});}});
    self.postMessage({type:'done',requestId:msg.requestId,adapter:PLAYER_ADAPTER_VERSION,view:result});
  }catch(error){
    self.postMessage({type:'error',requestId:msg.requestId,code:error.code??error.name,message:String(error.message||error)});
  }
};
// All engine modules are loaded once this line runs; the page starts the next worker after this message.
self.postMessage({type:'ready'});

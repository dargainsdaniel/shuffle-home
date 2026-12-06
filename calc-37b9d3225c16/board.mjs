import {fastClone} from './fastclone.mjs';
/** Pure, bounded board transitions. No clock, RNG, storage, scheduler or damage.
 * A complete Transition completes only its named scope, never a player action.
 * Layers: cloud is location-bound in the explicitly attributed legacy model;
 * frozen is icon-bound during gravity (frozen icons partition movement).
 * Mechanical swaps change icons only; their state/layers remain location-bound.
 * Gravity transports only the documented icon state fields below. Unknown state
 * meanings are preserved in incomplete results rather than dropped/reassigned.
 * Known icon state: phase, falling/active/claimed/original booleans and explicit
 * legacyMetal1..5|'METAL'. state:{} means normal/static for this selected model,
 * but does not mean an obstacle has a known lifetime or a skyfall role algorithm.
 */
import { RULES_VERSION, DATA_VERSION } from './rules/platforms.mjs';
import { UnsupportedBoardRuleError, failBoardRule, assertBoard, assertGeometry, assertRuleContext, assertSupports, assertKnownState, phaseOf, iconKey, recognizeMatches } from './matches.mjs';
export { UnsupportedBoardRuleError } from './matches.mjs';
export const BOARD_MODEL_VERSION = 'shuffle-calc-board-source-model-2026-10-16-v2';
const clone = value => fastClone(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const versions = context => ({rulesVersion:context?.rulesVersion,dataVersion:DATA_VERSION,boardModel:BOARD_MODEL_VERSION,platform:context?.platform});
const evidence = Object.freeze([
  Object.freeze({kind:'legacy-source-assertion',source:'SimulationCore.java',lines:'360-417',observed:false}),
  Object.freeze({kind:'legacy-source-assertion',source:'Effect.java',lines:'6588-6695,6927-6937',observed:false}),
  Object.freeze({kind:'attributed-source-assertion',source:'advanced-game-mechanics',lines:'37-60',observed:false}),
  Object.freeze({kind:'human-clarification',call:'call_ce71740e3e2d424181a117d2ab93a70f',platform:'Mobile',rule:'frozen-destination-blocked',observed:false})
]);
const issue = error => ({path:error.path ?? '',code:error.code ?? 'board-input',message:error.message});
function roster(team) {
  if(!object(team) || team.supportCount?.state!=='known' || ![3,4].includes(team.supportCount.value)) failBoardRule('support-count-required','team.supportCount');
  if(!Array.isArray(team.members) || team.members.length!==4 || !Array.isArray(team.defaultSupports) || !Array.isArray(team.nonSupports)) failBoardRule('support-roles-required','team');
  const supports=[];
  for(let slot=0;slot<team.supportCount.value;slot++) {
    const member=team.members[slot];
    if(member==='__empty__') {
      const defaults=team.defaultSupports.filter(row=>row?.slot===slot);
      if(defaults.length!==1) failBoardRule('default-support-required',`team.members.${slot}`);
      supports.push(defaults[0].member);
    } else supports.push(member);
  }
  supports.push(...team.nonSupports);
  if(team.fifthSupport?.state==='known') supports.push(team.fifthSupport.value);
  else if(team.fifthSupport?.state!=='not-applicable') failBoardRule('fifth-support-required','team.fifthSupport');
  return supports;
}
/** Board-only Validation; unrelated HP/history/skills are the engine's later gate.
 * Ordinary normal Pokemon/coin endpoints use selected legacy effect predicates.
 * Mobile frozen destination uses owner clarification; 3DS/cloud remains unknown.
 * This is source-model eligibility, not independently observed game legality.
 */
export function legalSwap(scenario,action) {
  const result={ok:false,supported:true,issues:[],versions:versions(scenario?.rules),evidence:clone(evidence)};
  const add=(path,code,message=code)=>result.issues.push({path,code,message});
  try {
    assertRuleContext(scenario?.rules); assertBoard(scenario?.board); assertGeometry(action);
    assertSupports(scenario.board,roster(scenario.team));
    assertKnownState(scenario.board);
  } catch(error) {
    if(!(error instanceof UnsupportedBoardRuleError)) throw error;
    result.issues.push(issue(error)); result.supported=!['unsupported-rules-version','unsupported-platform','unresolved-board-icon','support-count-required','support-roles-required','support-unresolved','default-support-required','fifth-support-required','board-member-required','obstacle-support-unresolved','obstacle-state-required','icon-state-unresolved','icon-phase-unresolved','cell-state-unresolved','block-variant-unresolved'].includes(error.code);
    return result;
  }
  for(const endpoint of ['pickup','destination']) {
    const index=action[endpoint],cell=scenario.board[index],path=`board.${index}`;
    if(cell.frozen) {
      if(endpoint==='destination' && scenario.rules.platform==='3DS') {add(path+'.frozen','frozen-destination-unresolved');result.supported=false;}
      else add(path+'.frozen','frozen-'+endpoint);
    }
    if(cell.cloud) {add(path+'.cloud','cloud-swap-unresolved');result.supported=false;}
    if(['rock','block'].includes(cell.icon.kind) || (endpoint==='pickup' && cell.icon.kind==='empty') || phaseOf(cell,index)!=='normal' || cell.state.active || cell.state.claimed) add(path,endpoint+'-not-eligible');
    if(Object.keys(cell.state).some(key=>!['phase','falling','active','claimed','original'].includes(key))) {add(path+'.state','swap-state-unresolved');result.supported=false;}
  }
  if(result.issues.length) return result;
  if(iconKey(scenario.board[action.pickup].icon)===iconKey(scenario.board[action.destination].icon)) add('action','same-icon');
  else {
    const after=applySwap(scenario.board,action);
    try {
      if(!recognizeMatches(after).some(match=>match.indices.includes(action.pickup)||match.indices.includes(action.destination))) add('action','no-endpoint-match');
    } catch(error) {
      if(!(error instanceof UnsupportedBoardRuleError)) throw error;
      result.issues.push(issue(error));result.supported=false;
    }
  }
  result.ok=result.issues.length===0;
  return result;
}
/** Mechanical icon exchange with detached Cells. Preconditions: valid geometry,
 * resolved board and unfrozen endpoints. Preserves all authored location state,
 * including clouds; does not establish eligibility, timing or game legality.
 */
export function applySwap(board,action) {
  assertBoard(board); assertGeometry(action);
  if(board[action.pickup].frozen || board[action.destination].frozen) failBoardRule('frozen-swap-precondition','action');
  const result=clone(board);
  [result[action.pickup].icon,result[action.destination].icon]=[result[action.destination].icon,result[action.pickup].icon];
  return result;
}
function initialTransition(board,context,scope) {
  return {status:'complete',scope,wholeActionComplete:false,versions:versions(context),board:clone(board),trace:[],pendingEvents:[],issues:[],evidence:[]};
}
function incomplete(result,error) {
  if(!(error instanceof UnsupportedBoardRuleError)) throw error;
  result.status='incomplete';result.reason=error.code;result.issues.push(issue(error));result.boundary={scope:result.scope,afterTraceEvents:result.trace.length};
  if(result.pendingCacheColumns?.length) result.boundary.pendingCacheColumns=clone(result.pendingCacheColumns);
  return result;
}
function assertLayerModel(context) { if(context.layerModel!=='legacy-cell-cloud-v1') failBoardRule('layer-model-unresolved','layerModel'); }
const dense = value => Array.isArray(value) && Array.from({length:value.length},(_,index)=>Object.hasOwn(value,index)).every(Boolean);
function ensureSkyfallIcon(icon,supports,path) {
  if(!object(icon) || !['pokemon','rock','block','coin'].includes(icon.kind)) failBoardRule('skyfall-icon-required',path);
  if(icon.kind==='pokemon') {
    if(!supports.some(s=>!Object.hasOwn(s,'kind') && s.pokemonId===icon.pokemonId && s.reference?.id===icon.pokemonId)) failBoardRule('skyfall-support-unresolved',path);
  } else if(!supports.some(s=>s.kind===icon.kind && object(s.state))) failBoardRule('skyfall-support-unresolved',path);
}
// One private kernel owns both the preserved static reader and native P.
function cacheCandidates(candidates,cooldown,bottom,left,right) {
  const initial=clone(candidates);
  let pool=initial.filter(icon=>!cooldown.active || !(icon.kind==='pokemon'&&icon.pokemonId===cooldown.megaPokemonId));
  const fallback=pool.length?clone(pool):initial;
  if(!pool.length)pool=clone(fallback);
  pool=pool.filter(icon=>![bottom,left,right].some(n=>n&&iconKey(icon)===iconKey(n)));
  const restored=!pool.length;
  return {pool:restored?clone(fallback):pool,fallback:restored};
}
export const NATIVE_CACHE_MODEL='native-agm-entry-projection-v1';
export const CACHE_LIFECYCLE_MODEL='agm-cache-lifecycle-erased-match-v1';
export const CACHE_PRIOR_MODEL='agm-empty-row-ltr-prior-v1';
export const NATIVE_CACHE_EVIDENCE=Object.freeze({status:'ASSUMPTIONS',projection:NATIVE_CACHE_MODEL,lifecycle:CACHE_LIFECYCLE_MODEL,prior:CACHE_PRIOR_MODEL,cooldownAge:'saturating-active-removal-count60-v1',observedGameTraces:0,humanCooldownCount:'unknown',assumptions:Object.freeze(['per-invocation kth column request waves','conceptual departing bottom icon','open edges','conditional uniform PCG or supplied tape; one draw including singleton','activation before distinct committed matched removals; saturated active age expires at60 or chain break','empty-row prior is artificial, not stationary'])});
export const nativeCacheEvidence=sky=>sky?.id===NATIVE_CACHE_MODEL?{...clone(NATIVE_CACHE_EVIDENCE),initialization:sky.parameters?.initialization,parameters:clone(sky.parameters)}:null;
const caches=new WeakMap(),waves=new WeakMap();
const cacheError=code=>{throw Object.assign(new Error(code),{code});};
const getCache=h=>caches.get(h)??cacheError('native-cache-handle-required');
const text=v=>typeof v==='string'&&v.trim().length>0;
const safe=v=>Number.isSafeInteger(v)&&v>=0;
/** @typedef {Readonly<object>} NativeCacheHandle Runtime identity; not JSON.
 * @typedef {Readonly<object>} CacheWaveHandle Runtime identity; not JSON.
 * @typedef {{id:string,requestId:string,ordinal:number,value:number,eventId:string,globalOrdinal?:number}} CacheDrawReceipt
 * @typedef {{kind:'inspect'}|{kind:'draw',receipt:CacheDrawReceipt}} CacheWaveCommand
 * @typedef {{status:'needs-draw'|'wave-complete',requestId:string|null,column:number|null,departures:object[],regenerations:object[],cache:object}} CacheWaveStep
 */
/** Runtime-only owner. Detached snapshots are diagnostics, never restore input. */
export function createNativeCache(sky,supports) {
  const p=sky?.parameters,c=p?.cooldown;
  if(sky?.kind!=='model'||sky.id!==NATIVE_CACHE_MODEL||!object(p)||p.lifecycle!==CACHE_LIFECYCLE_MODEL||
    Object.keys(p).some(k=>!['cache','candidates','cooldown','lifecycle','initialization','edgePolicy','distribution','entropy','draws'].includes(k))||
    !dense(p.candidates)||!p.candidates.length||!object(c)||typeof c.active!=='boolean'||!safe(c.processed)||c.processed>60||
    Object.keys(c).some(k=>!['active','megaPokemonId','processed','history'].includes(k))||
    !text(c.history)||!(c.megaPokemonId===null||text(c.megaPokemonId))||c.active&&(!text(c.megaPokemonId)||c.processed>=60)||
    p.edgePolicy!=='open'||p.distribution!=='uniform-conditional-model'||!['seeded','explicit-tape'].includes(p.entropy))cacheError('native-cache-state-required');
  const spawn=(x,path)=>{
    ensureSkyfallIcon(x,supports,path);
    // The icon-only cache contract cannot silently invent a block's metal age.
    if(x.kind==='block')cacheError('native-cache-icon-state-unresolved');
    if(Object.keys(x).some(k=>!(x.kind==='pokemon'?['kind','pokemonId']:['kind']).includes(k)))cacheError('native-cache-icon-required');
  };
  p.candidates.forEach((x,i)=>spawn(x,'native-cache.candidates.'+i));
  if(new Set(p.candidates.map(iconKey)).size!==p.candidates.length)cacheError('skyfall-candidates-duplicate');
  if(c.megaPokemonId!==null&&!supports.some(x=>x.pokemonId===c.megaPokemonId))cacheError('cooldown-mega-required');
  if(p.entropy==='explicit-tape'&&(!dense(p.draws)||p.draws.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>=1)))cacheError('native-cache-draws-required');
  const prior=p.initialization===CACHE_PRIOR_MODEL;
  if(prior?p.cache!==null:p.initialization!=='known-cache-v1'||!dense(p.cache)||p.cache.length!==6)cacheError('native-cache-initialization-required');
  if(!prior)p.cache.forEach((x,i)=>spawn(x,'native-cache.cache.'+i));
  const h=Object.freeze({});caches.set(h,{model:NATIVE_CACHE_MODEL,boardModel:BOARD_MODEL_VERSION,lifecycle:CACHE_LIFECYCLE_MODEL,initialization:p.initialization,candidates:clone(p.candidates),cooldown:clone(c),slots:prior?Array.from({length:6},()=>({kind:'uninitialized'})):p.cache.map(icon=>({kind:'ready',icon:clone(icon)})),revision:0,drawCursor:0,drawReceipts:[],lifecycleReceipts:[],lastOrder:-1,removals:[],activationId:null,pending:null,invocation:null,completedRequests:[],prior});return h;
}
export const cacheDrawCursor=h=>getCache(h).drawCursor;
/** Cheap readiness check without copying the receipts (Claude 2026-10-30). */
export function nativeCacheSupplyState(h){const c=getCache(h);return {prior:c.prior,ready:c.slots.every(x=>x.kind==='ready'),drawCursor:c.drawCursor};}
export function snapshotNativeCache(h){const c=getCache(h);return clone({...c,pending:c.pending?{id:c.pending.id,cursor:c.pending.cursor}:null});}
/** Lifecycle consumes committed ordered occurrences, never mutable coordinates. */
export function commitCacheLifecycle(h,receipt) {
  const c=getCache(h);
  if(c.invocation||c.pending)cacheError('native-cache-lifecycle-during-invocation');
  if(!object(receipt)||!text(receipt.id)||!safe(receipt.order)||!['activation','matched-removal','chain-break','nonmatch'].includes(receipt.kind))cacheError('native-cache-lifecycle-receipt-required');
  const old=c.lifecycleReceipts.find(r=>r.id===receipt.id);
  if(old){if(JSON.stringify(old)!==JSON.stringify(receipt))cacheError('native-cache-receipt-conflict');return snapshotNativeCache(h);}
  if(receipt.order<=c.lastOrder)cacheError('native-cache-lifecycle-order-unresolved');
  if(receipt.kind==='activation'&&!text(receipt.activationId)||receipt.kind==='matched-removal'&&(!text(receipt.tileIdentity)||!text(receipt.matchId)))cacheError('native-cache-lifecycle-receipt-required');
  if(receipt.kind==='activation'){c.cooldown.active=true;c.cooldown.processed=0;c.activationId=receipt.activationId;}
  if(receipt.kind==='matched-removal'&&!c.removals.includes(receipt.tileIdentity)){
    c.removals.push(receipt.tileIdentity);if(c.cooldown.active){c.cooldown.processed++;if(c.cooldown.processed>=60)c.cooldown.active=false;}
  }
  if(receipt.kind==='chain-break')c.cooldown.active=false;
  c.lastOrder=receipt.order;c.lifecycleReceipts.push(clone(receipt));c.revision++;return snapshotNativeCache(h);
}
/** Invocation lock prevents lifecycle changes while physical/cache work is pending. */
export function bindCacheInvocation(h,id,release=false){const c=getCache(h);if(!text(id))cacheError('native-cache-invocation-required');if(release){if(c.invocation!==id||c.pending)cacheError('native-cache-invocation-conflict');c.invocation=null;}else{if(c.invocation!==null)cacheError('native-cache-invocation-conflict');c.invocation=id;}}
/** Atomic all-departures barrier; caller has already preflighted actual targets.
 * wave={id,invocationId,requests:[{id,column}],initialBottom?:Icon[6]}.
 */
export function beginCacheWave(h,wave) {
  const c=getCache(h),requests=wave?.requests,prior=!!wave?.initialBottom;
  if(c.pending||!object(wave)||!text(wave.id)||!dense(requests)||!requests.length||requests.length>6||
    requests.some((r,i)=>!object(r)||!text(r.id)||!safe(r.column)||r.column>5||i&&requests[i-1].column>=r.column||c.completedRequests.includes(r.id))||
    new Set(requests.map(r=>r.id)).size!==requests.length||c.invocation!==wave.invocationId)cacheError('native-cache-wave-required');
  if(prior?(!c.prior||!dense(wave.initialBottom)||wave.initialBottom.length!==6||requests.length!==6):requests.some(r=>c.slots[r.column].kind!=='ready'))cacheError('native-cache-supply-pending');
  const departures=requests.map(r=>({...clone(r),icon:prior?null:clone(c.slots[r.column].icon)}));
  const w={id:wave.id,invocationId:wave.invocationId,requests:clone(requests),departures,initialBottom:clone(wave.initialBottom??null),cursor:0,revision:c.revision,receipts:[],results:[],cache:h};
  requests.forEach(r=>{c.slots[r.column]={kind:'pending',requestId:r.id};});c.pending=w;
  const handle=Object.freeze({});waves.set(handle,w);return {handle,departures:clone(departures)};
}
/** @param {CacheWaveHandle} handle @param {CacheWaveCommand} command @returns {CacheWaveStep} */
export function resumeCacheWave(handle,command={kind:'inspect'}) {
  const w=waves.get(handle)??cacheError('native-cache-wave-handle-required'),c=getCache(w.cache);
  const view=()=>({status:w.cursor===w.requests.length?'wave-complete':'needs-draw',requestId:w.requests[w.cursor]?.id??null,column:w.requests[w.cursor]?.column??null,departures:clone(w.departures),regenerations:clone(w.results),cache:snapshotNativeCache(w.cache)});
  if(!object(command)||!['inspect','draw'].includes(command.kind))cacheError('native-cache-command-required');
  if(command.kind==='inspect')return view();
  const r=command.receipt,old=w.receipts.find(x=>x.id===r?.id);
  if(old){if(JSON.stringify(old)!==JSON.stringify(r))cacheError('native-cache-receipt-conflict');return view();}
  const req=w.requests[w.cursor];
  if(c.drawReceipts.some(x=>x.id===r?.id))cacheError('native-cache-receipt-conflict');
  if(!req||c.pending!==w||c.revision!==w.revision||!object(r)||!text(r.id)||r.requestId!==req.id||r.ordinal!==c.drawCursor||!text(r.eventId)||typeof r.value!=='number'||!Number.isFinite(r.value)||r.value<0||r.value>=1)cacheError('native-cache-draw-receipt-required');
  const iconAt=i=>c.slots[i]?.kind==='ready'?c.slots[i].icon:null;
  const {pool,fallback}=cacheCandidates(c.candidates,c.cooldown,w.initialBottom?w.initialBottom[req.column]:w.departures[w.cursor].icon,iconAt(req.column-1),iconAt(req.column+1));
  const selected=clone(pool[Math.floor(r.value*pool.length)]);
  c.slots[req.column]={kind:'ready',icon:selected};c.drawCursor++;c.drawReceipts.push(clone(r));w.receipts.push(clone(r));
  w.results.push({kind:'cache-regenerate',requestId:req.id,column:req.column,candidates:clone(pool),fallback,selected:clone(selected),receipt:clone(r),model:NATIVE_CACHE_MODEL});c.completedRequests.push(req.id);w.cursor++;
  if(w.cursor===w.requests.length){c.pending=null;c.prior=false;}
  return view();
}
function skyfallReader(skyfall,context,result) {
  if(!object(skyfall)) failBoardRule('skyfall-required','skyfall');
  result.skyfall=clone(skyfall);result.consumed=0;
  const supports=context.supports;
  if(skyfall.kind==='sequence') {
    if(skyfall.order!=='column-top-entry-v1' || !Array.isArray(skyfall.sequence)) failBoardRule('skyfall-order-required','skyfall');
    // All tokens are validated before any fill; no random/empty fallback.
    for(const [i,token] of skyfall.sequence.entries()) {
      if(!object(token) || !Number.isInteger(token.column) || token.column<0 || token.column>5) failBoardRule('skyfall-column-required',`skyfall.sequence.${i}`);
      ensureSkyfallIcon(token.icon,supports,`skyfall.sequence.${i}.icon`);
      if(Object.keys(token).some(key=>!['column','icon','state'].includes(key))) failBoardRule('skyfall-token-unresolved',`skyfall.sequence.${i}`);
      if(token.state!==undefined && (!object(token.state) || Object.keys(token.state).some(key=>key!=='legacyMetal') || (Object.hasOwn(token.state,'legacyMetal') && (token.icon.kind!=='block' || ![1,2,3,4,5,'METAL'].includes(token.state.legacyMetal))))) failBoardRule('skyfall-state-unresolved',`skyfall.sequence.${i}.state`);
    }
    return column=>{
      const token=skyfall.sequence[result.consumed];
      if(!token) failBoardRule('skyfall-exhausted','skyfall.sequence');
      if(token.column!==column) failBoardRule('skyfall-column-order','skyfall.sequence.'+result.consumed);
      result.consumed++;result.skyfall.sequence=clone(skyfall.sequence.slice(result.consumed));
      return {icon:clone(token.icon),state:clone(token.state ?? {})};
    };
  }
  if(skyfall.kind!=='model') failBoardRule('skyfall-required','skyfall');
  if(skyfall.id==='explicit-no-skyfall-v1') {
    if(!object(skyfall.parameters) || Object.keys(skyfall.parameters).length) failBoardRule('no-skyfall-conditions','skyfall.parameters');
    result.evidence.push({kind:'explicit-model-condition',model:skyfall.id,claim:'No new icons in this bounded static transition; not whole-action completion.',observed:false});
    return null;
  }
  if(skyfall.id!=='agm-cache-explicit-draws-v1') failBoardRule('skyfall-model-unresolved','skyfall.id');
  const p=skyfall.parameters;
  if(!object(p) || !dense(p.cache) || p.cache.length!==6 || !dense(p.candidates) || !p.candidates.length || !object(p.cooldown) || typeof p.cooldown.active!=='boolean' || (p.cooldown.active && typeof p.cooldown.megaPokemonId!=='string') || !Object.hasOwn(p.cooldown,'megaPokemonId') || p.edgePolicy!=='open' || p.distribution!=='uniform-conditional-model' || !dense(p.draws) || p.draws.some(draw=>typeof draw!=='number'||!Number.isFinite(draw)||draw<0||draw>=1)) failBoardRule('cached-skyfall-state-required','skyfall.parameters');
  if(p.cooldown.active && (!p.cooldown.megaPokemonId.trim() || !supports.some(support=>support.pokemonId===p.cooldown.megaPokemonId))) failBoardRule('cooldown-mega-required','skyfall.parameters.cooldown.megaPokemonId');
  p.cache.forEach((icon,i)=>ensureSkyfallIcon(icon,supports,`skyfall.parameters.cache.${i}`));
  p.candidates.forEach((icon,i)=>ensureSkyfallIcon(icon,supports,`skyfall.parameters.candidates.${i}`));
  if(new Set(p.candidates.map(iconKey)).size!==p.candidates.length) failBoardRule('skyfall-candidates-duplicate','skyfall.parameters.candidates');
  const parameters=result.skyfall.parameters;
  let departures=new Map();
  result.regenerated=0;
  result.evidence.push({kind:'attributed-model-with-assumptions',source:'advanced-game-mechanics',lines:'104-151',model:skyfall.id,assumptions:['open edges (source explicitly uncertain)','conditional uniform mapping of supplied draws, not game RNG','fixed known cooldown/cache in a no-event static transition'],observed:false});
  const next=column=>{
    if(result.regenerated>=p.draws.length) failBoardRule('skyfall-draws-exhausted','skyfall.parameters.draws');
    const dropped=clone(departures.get(column).icon);
    const {pool,fallback:restored}=cacheCandidates(p.candidates,p.cooldown,dropped,parameters.cache[column-1],parameters.cache[column+1]);
    const selected=pool[Math.floor(p.draws[result.regenerated]*pool.length)];
    parameters.cache[column]=clone(selected);
    const regeneration={kind:'cache-regenerate',column,candidates:clone(pool),fallback:restored,selected:clone(selected),model:skyfall.id};
    result.regenerated++;parameters.draws=clone(p.draws.slice(result.regenerated));
    result.pendingCacheColumns=result.pendingCacheColumns.filter(pending=>pending!==column);
    return {icon:dropped,state:{},regeneration};
  };
  // AGM133-147: all departing cache cells are vacant in this entry round
  // before B/C/D regenerate left-to-right. Preserve known drops even when a
  // later regeneration lacks a supplied draw; null cache cells are then an
  // explicitly incomplete partial state with named pending columns.
  next.beginRound=columns=>{
    departures=new Map(columns.map(column=>[column,{icon:clone(parameters.cache[column]),state:{}}]));
    columns.forEach(column=>{parameters.cache[column]=null;});
    result.consumed+=columns.length;
    result.pendingCacheColumns=[...columns];
    return departures;
  };
  return next;
}
/** Stable compaction only: no animation, match activation, block aging or cascades.
 * Context selects gravityModel:'stable-partitions-v1', layerModel and supports.
 * Skyfall sequence tokens {column:0..5,icon,state?} enter affected columns
 * left-to-right per entry round, with each column filling deepest-first.
 * This sequence includes any known
 * cached icons; it is not inferred from an opaque Task1 sequence container.
 * The versioned cached model requires known cache/candidates/cooldown, explicit
 * open-edge assumption and supplied [0,1) draws under its declared distribution.
 */
export function advanceGravity(board,skyfall,ruleContext) {
  const result=initialTransition(board,ruleContext,'gravity-transition');
  try {
    assertRuleContext(ruleContext); assertBoard(board);assertSupports(board,ruleContext.supports);assertKnownState(board);assertLayerModel(ruleContext);
    if(ruleContext.gravityModel!=='stable-partitions-v1') failBoardRule('gravity-model-unresolved','gravityModel');
    board.forEach((cell,index)=>{if(phaseOf(cell,index)!=='normal'||cell.state.active||cell.state.claimed) failBoardRule('pending-board-events',`board.${index}.state`);});
    const next=skyfallReader(skyfall,ruleContext,result);
    result.evidence.push({kind:'conditional-static-model',model:'stable-partitions-v1',source:'AGM37-47; SimulationState382-420 cloud anchoring',observed:false});
    const entrySlots=Array.from({length:6},()=>[]);
    for(let column=0;column<6;column++) {
      let first=0;
      while(first<6) {
        if(board[first*6+column].frozen) {first++;continue;}
        let last=first;
        while(last+1<6&&!board[(last+1)*6+column].frozen) last++;
        const sources=[];
        for(let row=first;row<=last;row++) if(board[row*6+column].icon.kind!=='empty') sources.push(row*6+column);
        for(let row=first;row<=last;row++) {const i=row*6+column; result.board[i]={icon:{kind:'empty'},frozen:false,cloud:board[i].cloud,state:{}};}
        const start=last-sources.length+1;
        sources.forEach((from,offset)=>{
          const to=(start+offset)*6+column;
          result.board[to]={...clone(board[from]),cloud:board[to].cloud};
          if(from!==to) result.trace.push({kind:'fall',from,to,icon:clone(board[from].icon),model:'stable-partitions-v1',timing:'not-modeled'});
        });
        if(first===0&&next) for(let row=start-1;row>=0;row--) entrySlots[column].push(row*6+column);
        first=last+1;
      }
    }
    const drop=(column,token)=>{
      const to=entrySlots[column].shift();
      result.board[to]={icon:token.icon,frozen:false,cloud:board[to].cloud,state:token.state};
      result.trace.push({kind:'skyfall',column,to,icon:clone(token.icon),order:skyfall.kind==='sequence'?skyfall.order:skyfall.id,timing:'not-modeled'});
      if(token.regeneration) result.trace.push(token.regeneration);
    };
    while(entrySlots.some(slots=>slots.length)) {
      const columns=entrySlots.map((slots,column)=>slots.length?column:null).filter(column=>column!==null);
      if(next.beginRound) {
        const departures=next.beginRound(columns);
        columns.forEach(column=>drop(column,departures.get(column)));
        for(const column of columns) result.trace.push(next(column).regeneration);
      } else for(const column of columns) drop(column,next(column));
    }
    return result;
  } catch(error) {return incomplete(result,error);}
}
/** Explicit supplied board events only. No automatic scheduler/extra player move.
 * event={kind,indices:number[],phase?}; models must match exact known identifiers.
 * ordinary-erase is the no-intervening-effects projection of legacy erasure
 * initialization/clear (frozen status captured here); force-erase is its explicit
 * force branch. Targets active/claimed by another effect remain unsupported.
 * Timing/scheduling is external. Retained frozen cells report the separate
 * legacy1-tick release; unfreeze reports its legacy83-tick release. These are
 * not AGM92-frame normalization or confirmed current game timings.
 * uncloud/unfreeze are separate; unfreeze does not call the unused legacy
 * getUnfreezeReplacement helper. rock-adjacency indices must be the
 * icons actually erased by a prior ordinary erasure (not merely matched cells).
 * legacy-block-tick requires phase:'action-start', exact state.legacyMetal variant;
 * variant1 schedules delayed force-erasure, never immediately erases. Frozen or
 * pending variants remain incomplete. No unspecified initial age is assigned.
 */
export function resolveBoardEvent(board,event,ruleContext) {
  const result=initialTransition(board,ruleContext,'board-event');
  try {
    assertRuleContext(ruleContext);assertBoard(board);assertKnownState(board);assertLayerModel(ruleContext);
    if(ruleContext.eventModel!=='legacy-board-events-v1') failBoardRule('event-model-unresolved','eventModel');
    if(!object(event)||!dense(event.indices)||event.indices.some(i=>!Number.isInteger(i)||i<0||i>35)||new Set(event.indices).size!==event.indices.length) failBoardRule('event-indices','event');
    const supported=['ordinary-erase','force-erase','uncloud','unfreeze','rock-adjacency','legacy-block-tick'];
    if(!supported.includes(event.kind)) failBoardRule('board-event-unresolved','event.kind');
    if(['ordinary-erase','force-erase'].includes(event.kind)) for(const index of event.indices) if(board[index].state.active || board[index].state.claimed) failBoardRule('active-erasure-unresolved',`board.${index}.state`);
    result.evidence.push({kind:'legacy-source-model',model:'legacy-board-events-v1',source:'EraseComboEffect67-80,110-111; SimulationTask792-830,980-1010,1272-1301; Species323-336; Effect6952-6954',observed:false,timing:'supplied event; no game-time conversion'});
    const erase=(index,force)=>{
      const cell=result.board[index],before=clone(cell);
      if(!force&&cell.frozen) {
        cell.frozen=false;
        result.pendingEvents.push({kind:'legacy-thaw-release',indices:[index],delay:1,unit:'legacy-solver-tick'});
      }
      else {cell.icon={kind:'empty'};cell.frozen=false;cell.state={};if(force) cell.cloud=false;}
      result.trace.push({kind:event.kind,index,before,after:clone(cell),timing:'caller-supplied-event'});
    };
    if(event.kind==='legacy-block-tick') {
      if(event.phase!=='action-start') failBoardRule('block-phase-required','event.phase');
      const expiring=[];
      // Preflight whole tick before changing any block or scheduling any erase.
      board.forEach((cell,index)=>{
        if(cell.icon.kind!=='block') return;
        if(cell.frozen||phaseOf(cell,index)!=='normal'||cell.state.active||cell.state.claimed) failBoardRule('block-expiry-unresolved',`board.${index}`);
        if(![1,2,3,4,5,'METAL'].includes(cell.state.legacyMetal)) failBoardRule('block-variant-required',`board.${index}.state.legacyMetal`);
      });
      result.board.forEach((cell,index)=>{
        if(cell.icon.kind!=='block') return;
        const before=clone(cell);
        if(cell.state.legacyMetal===1) expiring.push(index);
        else {cell.state.legacyMetal=cell.state.legacyMetal==='METAL'?4:cell.state.legacyMetal-1; result.trace.push({kind:event.kind,index,before,after:clone(cell),phase:'action-start'});}
      });
      if(expiring.length) result.pendingEvents.push({kind:'force-erase',indices:expiring,delay:82,unit:'legacy-solver-tick'});
      // The separate shatter schedule is reported explicitly, never auto-applied.
      const rocks=adjacentRocks(result.board,expiring);
      if(rocks.length) result.pendingEvents.push({kind:'force-erase',indices:rocks,delay:85,unit:'legacy-solver-tick'});
    } else if(event.kind==='rock-adjacency') {
      adjacentRocks(board,event.indices).forEach(index=>erase(index,true));
    } else for(const index of event.indices) {
      if(event.kind==='ordinary-erase') erase(index,false);
      else if(event.kind==='force-erase') erase(index,true);
      else {
        const cell=result.board[index],before=clone(cell);
        if(event.kind==='uncloud') cell.cloud=false;
        else {
          cell.frozen=false;
          if(Object.hasOwn(cell.state,'claimed')) cell.state.claimed=false;
          result.pendingEvents.push({kind:'legacy-thaw-release',indices:[index],delay:83,unit:'legacy-solver-tick'});
        }
        result.trace.push({kind:event.kind,index,before,after:clone(cell),timing:'caller-supplied-event'});
      }
    }
    return result;
  } catch(error) {return incomplete(result,error);}
}
function adjacentRocks(board,erased) {
  const found=new Set();
  for(const i of erased) for(const neighbor of [i%6>0?i-1:-1,i%6<5?i+1:-1,i>=6?i-6:-1,i<30?i+6:-1]) {
    if(neighbor<0) continue;
    const cell=board[neighbor];
    if(cell.icon.kind==='rock'&&phaseOf(cell,neighbor)==='normal'&&!cell.state.active&&!cell.state.claimed) found.add(neighbor);
  }
  return [...found].sort((a,b)=>a-b);
}
/** Narrow real handler references for later engine join; no mutation of Task2
 * inventory, no arbitrary supported flag, and no whole-action coverage claim.
 * The engine must validate each operation's exact model/prerequisites separately.
 */
export const BOARD_CAPABILITIES=Object.freeze(['Mobile','3DS'].flatMap(platform=>[
  ['@phase/directed-swap',legalSwap,'source-selected-static-eligibility'],
  ['@phase/gravity-cascade',advanceGravity,'conditional-static-gravity-only'],
  ['@phase/overlays',resolveBoardEvent,'explicit-legacy-event-only']
].map(([ruleId,handler,scope])=>Object.freeze({ruleId,platform,rulesVersion:RULES_VERSION,modelVersion:BOARD_MODEL_VERSION,handler,scope,wholeActionComplete:false,observed:false}))));

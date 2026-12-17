import {fastClone} from './fastclone.mjs';
/** Source-selected native event scheduling. Native ticks have no implicit wall-time
* conversion. This is transient execution state, never a stored Scenario format.
* One ledger owns dispatch; source operation snapshots remain inside their owners.
*/
import {beginCacheWave,resumeCacheWave,snapshotNativeCache,bindCacheInvocation,cacheDrawCursor as getDrawCursor,nativeCacheSupplyState} from './board.mjs';
export const TIMELINE_MODEL_VERSION = 'shuffle-calc-timeline-source-model-2026-10-16-v3';
export const clone = value => fastClone(value);
export const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const dense = v => Array.isArray(v) && Array.from({
  length: v.length
}, (_, i) => Object.hasOwn(v, i)).every(Boolean);
export const int = (v, min = 0) => Number.isSafeInteger(v) && v >= min;
export function fail(code, path = '', detail) {
  throw Object.assign(new Error(detail??code), { code, path });
}
export function equal(a, b) {
  if (a === b) {
    return true;
  }
  if (!object(a) && !Array.isArray(a) || !object(b) && !Array.isArray(b) || Array.isArray(a) !== Array.isArray(b)) {
    return false;
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && equal(a[k], b[k]));
}
export function validateRegistries(s) {
  for (const key of ['claims', 'activeEffects']) {
    const rows = s.combat?.[key];
    if (!dense(rows)) {
      fail('timeline-registrations-required', 'analysis.timeline.'+key);
    }
    const ids = new Set();
    for (const row of rows) {
      if (!object(row) || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id) || !dense(row.indices) ||
        !row.indices.length || row.indices.some(i => !int(i) || i>35) || new Set(row.indices).size !== row.indices.length)fail('timeline-registration-invalid', 'combat.'+key);
      if (key === 'activeEffects' && !['match', 'mega', 'erase', 'thaw'].includes(row.kind)) {
        fail('timeline-registration-invalid', 'combat.'+key);
      }
      ids.add(row.id);
    }
  }
  for (let i = 0; i<36; i++)for (const [flag, key] of [['active', 'activeEffects'], ['claimed', 'claims']]) {
    if (Object.hasOwn(s.board[i].state, flag) && s.board[i].state[flag] !== s.combat[key].some(x => x.indices.includes(i)))fail('timeline-registration-projection-conflict', `board.${i}.state.${flag}`);
  }
}
/** Identity check for a source-removed originating whole claim. Physical
 * registry validation precedes any main-only arithmetic projection. */
export function validateSourceActivationBinding(state,match,origin) {
  validateRegistries(state);
  if(!object(origin)||origin.id!==state.combat.matchEventId||origin.inputRevision!==state.revision||
    origin.chainId!==state.combat.chainId||origin.model!==TIMELINE_MODEL_VERSION||
    !equal(origin.indices,match.indices)||!equal(origin.match?.indices,match.indices)||
    !equal(origin.match?.icon,match.icon)||origin.match.orientation!==match.orientation||
    state.combat.claims.some(c=>c.id===origin.id))fail('registered-shape-origin-invalid');
}
export function projectRegistries(s) {
  for (let i = 0; i<36; i++) {
    s.board[i].state.active = s.combat.activeEffects.some(x => x.indices.includes(i));
    s.board[i].state.claimed = s.combat.claims.some(x => x.indices.includes(i));
  }
}
export class EventLedger {
  #pins;
  #rows = new Map();
  #next = 0;
  constructor(pins) {
    this.#pins = clone(pins);
  }
  capture(payload, { due, origin, ordinal, combat }  = {}) {
    if (!int(due) || typeof origin !== 'string' || !int(ordinal)) {
      fail('event-capture-required');
    }
    const key = JSON.stringify([origin, ordinal]);
    if (this.#rows.has(key)) {
      fail('event-duplicate-capture');
    }
    const row = {
      key,
      pins: clone(this.#pins),
      payload: clone(payload),
      due,
      origin,
      ordinal,
      sequence: this.#next++,
      combat: clone(combat),
      state: 'pending'
    };
    this.#rows.set(key, row);
    return clone(row);
  }
  pending() {
    return [...this.#rows.values()].filter(r => r.state === 'pending').map(clone);
  }
  /** Read-only view of pending rows (Claude 2026-10-30): callers must not mutate them. */
  pendingView() {
    return [...this.#rows.values()].filter(r => r.state === 'pending');
  }
  next() {
    const row = this.pendingView().sort((a, b) => a.due-b.due || a.sequence-b.sequence)[0];
    return row ? clone(row) : null;
  }
  dispatch(row, pins) {
    const stored = this.#rows.get(row?.key);
    if (stored?.state === 'dispatched') {
      fail('event-duplicate-discharge');
    }
    if (!stored || !equal(stored, row) || !equal(this.#pins, pins)) {
      fail('event-stale-capture');
    }
    stored.state = 'dispatched';
    return clone(stored.payload);
  }
  snapshot() {
    return [...this.#rows.values()].map(clone);
  }
}
/** Prove absence of movement without flattening animation or generating icons.
* Active/claimed/frozen icons partition a column. Empty cells above a resting
* bottom icon do not imply that icon falls. New entry demand remains separate.
*/
function nativeMovable(s, i) {
  return !s.board[i].state.active && !s.board[i].state.claimed && !s.board[i].frozen && s.board[i].icon.kind !== 'empty';
}
function nativeHeights(s, pos, col) {
  const h = Array(6).fill(0);
  for (let row = 5; row >= 0; row--) {
    const i = row*6+col, c = s.board[i], below = i+6;
    let belowPosition = 0, belowHeight = 0;
    // The inspected Java tests isActive(row,col), not row+1: keep literal.
    if (row<5 && (nativeMovable(s, below) || s.board[below].icon.kind === 'empty' && !c.state.active)) {
      belowPosition = pos[below];
      belowHeight = h[row+1];
    }
    const myPosition = c.icon.kind === 'empty' && !c.state.active?16: pos[i];
    h[row] = belowHeight+myPosition-belowPosition;
    if (h[row]<0) {
      fail('native-gravity-negative-height');
    }
  }
  return h;
}
export function gravityDemand(s, feeder = null, positions = Array(36).fill(0)) {
  const moves = [];
  for (let col = 0; col<6; col++) {
    let vacancy = false;
    for (let row = 5; row >= 0; row--) {
      const i = row*6+col, c = s.board[i];
      if (c.frozen || c.state.active || c.state.claimed) {
        vacancy = false;
        continue;
      }
      if (c.icon.kind === 'empty') {
        vacancy = true;
      }
      else if (vacancy)moves.push(i);
    }
  }
  const entries = [];
  for (let col = 0; col<6; col++) {
    for (let row = 0; row<6; row++) {
      const c = s.board[row*6+col];
      if (c.frozen || c.state.active || c.state.claimed) {
        break;
      }
      if (c.icon.kind === 'empty') {
        entries.push(col);
      }
    }
  }
  // Match literal native feeder availability, including its stale initial size.
  // An unused token under an occupied top cell is not current entry demand.
  const feederEntries = [];
  for (let col = 0; col < 6; col++) {
    if (feeder?.initialSizes[col] > 0 && s.board[col].icon.kind === 'empty' &&
      nativeHeights(s, positions, col)[0] > 0) {
      feederEntries.push(col);
    }
  }
  return { moves, entries, feederEntries };
}
/** Literal conditional Java displacement model (SimulationTask416-552,
* SimulationState FALL_DISTANCE16 and swapTiles382-420), no time conversion.
* No feeder is inferred here. Positions are transient native subcell offsets.
* Called at each source gravity phase; dt0 starts falling without teleporting.
*/
export function advanceNativeGravity(state, positions, increment, feeder = null) {
  if (!dense(positions) || positions.length !== 36 || positions.some(p => !int(p) || p >= 16) || !int(increment)) {
    fail('native-gravity-state-required');
  }
  const s = clone(state), pos = clone(positions), trace = [], feed = clone(feeder);
  let minHeight = null;
  const output = blocked => ({
    combatState: s, positions: pos, nextBumpDelay: minHeight, trace, ...(feed?{
      feeder: feed
    }
    : {}), ...(blocked?{ blocked }
    : {})
  });
  const block = (code, details) => {
    trace.push({
      kind: 'native-feeder-blocked', code, details
    });
    return output({ code, details });
  };
  if (feed && (!dense(feed.columns) || feed.columns.length !== 6 || feed.columns.some(c => !dense(c)) ||
    !dense(feed.initialSizes) || feed.initialSizes.length !== 6 || feed.initialSizes.some((n, i) => !int(n) ||
    n<feed.columns[i].length)))fail('native-feeder-state-required');
  const movable = i => nativeMovable(s, i);
  const heights = col => nativeHeights(s, pos, col);
  for (let col = 0; col<6; col++) {
    const initial = heights(col);
    for (let row = 5; row >= 0; row--) {
      const from = row*6+col, n = Math.min(increment, initial[row]);
      if (n>0 && movable(from)) {
        let destPos = pos[from]-n%16, destRow = row+Math.floor(n/16);
        while (destPos<0) {
          destPos += 16;
          destRow++;
        }
        if (destRow>5) {
          fail('native-gravity-destination-outside-board');
        }
        const to = destRow*6+col;
        if (to !== from || destPos !== pos[from]) {
          const fromCloud = s.board[from].cloud, toCloud = s.board[to].cloud;
          [s.board[from], s.board[to]] = [s.board[to], s.board[from]];
          s.board[from].cloud = fromCloud;
          s.board[to].cloud = toCloud;
          [pos[from], pos[to]] = [pos[to], pos[from]];
          pos[to] = destPos;
          s.board[to].state.falling = true;
          trace.push({
            kind: 'native-fall', from, to, position: destPos, displacement: n, model: 'legacy-native-16-v1'
          });
        }
      } else if (n>0 && row === 0 && feed?.initialSizes[col]>0 && s.board[from].icon.kind === 'empty') {
        const rowSpace = 1+Math.floor(n/16), destPos = 16-n%16;
        for (let fedRow = rowSpace-1; fedRow >= 0; fedRow--) {
          const to = fedRow*6+col, occupied = to<36 && s.board[to].icon.kind !== 'empty';
          const details = {
            column: col, topHeight: initial[0], displacement: n, rowSpace, destination: to, position: destPos, occupied
          };
          if (to >= 36 || occupied || s.board[to].frozen || s.board[to].state.active || s.board[to].state.claimed) {
            return block('legacy-feeder-placement-conflict', details);
          }
          // Source sizes remain positive after a poll. Stop at the actual affected
          // empty poll, preserving every earlier valid placement in this phase.
          if (!feed.columns[col].length) {
            return block('legacy-feeder-exhausted-poll', details);
          }
          const token = feed.columns[col].shift();
          const original = s.board[to].state.original??false;
          s.board[to].icon = clone(token.icon);
          s.board[to].frozen = false;
          s.board[to].state = {
            ...clone(token.state??{}), active: false, claimed: false, falling: true, original
          };
          pos[to] = Math.min(destPos, 15);
          trace.push({
            kind: 'native-feeder-poll',
            column: col,
            to,
            icon: clone(token.icon),
            position: pos[to],
            sourcePosition: destPos,
            remaining: feed.columns[col].length,
            source: 'SimulationTask473-508; SimulationFeeder.pollColumn'
          });
        }
      }
    }
    const post = heights(col);
    for (let row = 5; row >= 0; row--) {
      const i = row*6+col;
      if (!movable(i)) {
        if (row === 0 && feed?.initialSizes[col]>0 && s.board[i].icon.kind === 'empty') {
          minHeight = minHeight === null?post[row]: Math.min(minHeight, post[row]);
        }
        continue;
      }
      if (s.board[i].state.falling && post[row] === 0) {
        s.board[i].state.falling = false;
        trace.push({
          kind: 'native-landed', index: i
        });
      }
      else if (post[row]>0) {
        s.board[i].state.falling = true;
        minHeight = minHeight === null?post[row]: Math.min(minHeight, post[row]);
      }
    }
  }
  return output();
}
const nativeInvocations=new WeakMap();
/** @typedef {Readonly<object>} NativeGravityHandle Runtime identity; not JSON.
 * @typedef {{kind:'advance'}|{kind:'inspect'}|{kind:'draw',receipt:import('./board.mjs').CacheDrawReceipt}} NativeGravityCommand
 * @typedef {{invocationId:string,callerPhase:string,timestamp:number,increment:number,nextBumpTime:number|null,lastGravityTime:number|null,boardChanged?:boolean}} NativeGravityClock
 * @typedef {{status:'yield'|'needs-draw'|'complete'|'blocked',phase:string,combatState:object,positions:number[],cache:object,drawCursor:number,departureTotal:number,regenerationTotal:number,fallingCount:number,boardChanged:boolean,minHeight:number|null,nextBumpTime:number|null,lastGravityTime:number|null,trace:object[],requestId:string|null,blocked?:object}} NativeGravityStep
 */
function invocation(handle){return nativeInvocations.get(handle)??fail('native-cache-gravity-handle-required');}
/** Own one complete native invocation. Cooperative checkpoints never dispatch
 * effects or advance native time; actual row-loop requests supply kth waves. */
/** @param {object} state @param {number[]} positions @param {import('./board.mjs').NativeCacheHandle} cache @param {NativeGravityClock} clock @returns {NativeGravityHandle} */
export function beginNativeCacheGravity(state,positions,cache,clock) {
  if(!object(state)||!dense(state.board)||state.board.length!==36||state.board.some(c=>!object(c)||!object(c.icon)||!['empty','pokemon','rock','block','coin'].includes(c.icon.kind)||typeof c.frozen!=='boolean'||!object(c.state)||['falling','original','active','claimed'].some(k=>Object.hasOwn(c.state,k)&&typeof c.state[k]!=='boolean'))||
    !dense(positions)||positions.length!==36||positions.some(p=>!int(p)||p>=16)||!object(clock)||
    typeof clock.invocationId!=='string'||!clock.invocationId.trim()||typeof clock.callerPhase!=='string'||!clock.callerPhase.trim()||!int(clock.timestamp)||!int(clock.increment)||
    ![clock.nextBumpTime,clock.lastGravityTime].every(v=>v===null||int(v)))fail('native-cache-gravity-state-required');
  const c=nativeCacheSupplyState(cache);if(c.prior||!c.ready)fail('native-cache-supply-pending');
  validateRegistries(state);
  bindCacheInvocation(cache,clock.invocationId);
  // Claude 2026-10-30: the invocation owns the engine's live combat state (the engine adopts it back on every
  // step), so it is not copied here.
  const h=Object.freeze({}),x={s:state,pos:clone(positions),cache,clock:clone(clock),phase:'movement',status:'yield',column:0,initialHeights:[],requestsByColumn:Array.from({length:6},()=>[]),waveOrdinal:0,wave:null,waveView:null,maintenanceColumn:0,postHeights:[],minHeight:null,boardChanged:!!clock.boardChanged,nextBumpTime:clock.nextBumpTime,lastGravityTime:clock.lastGravityTime,departureTotal:0,regenerationTotal:0,initialDrawCursor:c.drawCursor,trace:[],blocked:null};
  nativeInvocations.set(h,x);return h;
}
export function snapshotNativeCacheGravity(handle,shared=false) {
  const x=invocation(handle);
  // Claude 2026-10-29: shared=true is the engine's internal per-step view. It aliases the live
  // combat state and trace (read-only for the caller) and snapshots the cache lazily, instead of
  // deep-cloning growing receipts on every gravity step. Public/inspect snapshots stay full copies.
  // Engine-internal step view: only the fields the engine reads, aliasing live invocation data (read-only).
  if(shared===true)return {status:x.status,phase:x.phase,timelineModel:TIMELINE_MODEL_VERSION,clock:x.clock,combatState:x.s,positions:x.pos.slice(),trace:x.trace,requestId:x.waveView?.requestId??null,nextBumpTime:x.nextBumpTime,lastGravityTime:x.lastGravityTime,fallingCount:x.s.board.filter(c=>c.state.falling).length,boardChanged:x.boardChanged,minHeight:x.minHeight,...(x.blocked?{blocked:clone(x.blocked)}:{})};
  const cache=snapshotNativeCache(x.cache);
  // shared==='final': engine-owned record of an ended invocation. The engine replaces combatState with its live
  // state and never mutates the ended trace, so neither is copied (Claude 2026-10-30).
  if(shared==='final')return {status:x.status,phase:x.phase,timelineModel:TIMELINE_MODEL_VERSION,clock:clone(x.clock),column:x.column,waveOrdinal:x.waveOrdinal,maintenanceColumn:x.maintenanceColumn,combatState:null,positions:clone(x.pos),cache,drawCursor:cache.drawCursor,departureTotal:x.departureTotal,regenerationTotal:x.regenerationTotal,fallingCount:x.s.board.filter(c=>c.state.falling).length,boardChanged:x.boardChanged,minHeight:x.minHeight,nextBumpTime:x.nextBumpTime,lastGravityTime:x.lastGravityTime,initialHeights:clone(x.initialHeights),requestsByColumn:clone(x.requestsByColumn),postHeights:clone(x.postHeights),trace:x.trace,requestId:x.waveView?.requestId??null,...(x.blocked?{blocked:clone(x.blocked)}:{})};
  return {status:x.status,phase:x.phase,timelineModel:TIMELINE_MODEL_VERSION,clock:clone(x.clock),column:x.column,waveOrdinal:x.waveOrdinal,maintenanceColumn:x.maintenanceColumn,combatState:clone(x.s),positions:clone(x.pos),cache,drawCursor:cache.drawCursor,departureTotal:x.departureTotal,regenerationTotal:x.regenerationTotal,fallingCount:x.s.board.filter(c=>c.state.falling).length,boardChanged:x.boardChanged,minHeight:x.minHeight,nextBumpTime:x.nextBumpTime,lastGravityTime:x.lastGravityTime,initialHeights:clone(x.initialHeights),requestsByColumn:clone(x.requestsByColumn),postHeights:clone(x.postHeights),trace:clone(x.trace),requestId:x.waveView?.requestId??null,...(x.blocked?{blocked:clone(x.blocked)}:{})};
}
/** @param {NativeGravityHandle} handle @param {NativeGravityCommand} command @returns {NativeGravityStep} */
export function resumeNativeCacheGravity(handle,command={kind:'advance'}) {
  const x=invocation(handle),view=()=>snapshotNativeCacheGravity(handle,true),block=(code,details)=>{x.blocked={code,details};x.status='blocked';x.phase='blocked';x.trace.push({kind:'native-cache-blocked',code,details});return view();};
  if(!object(command)||!['inspect','advance','draw'].includes(command.kind))fail('native-cache-gravity-command-required');
  if(command.kind==='inspect')return view();
  if(x.status==='blocked'||x.status==='complete'){if(command.kind==='draw')fail('native-cache-gravity-already-ended');return view();}
  const s=x.s,pos=x.pos,clock=x.clock;
  if(command.kind==='draw'){
    if(x.phase!=='wave-regeneration')fail('native-cache-gravity-draw-phase-required');
    const old=x.waveView.regenerations.length;x.waveView=resumeCacheWave(x.wave,command);
    x.trace.push(...clone(x.waveView.regenerations.slice(old)));x.regenerationTotal+=x.waveView.regenerations.length-old;
    x.status='yield';return view();
  }
  if(x.phase==='movement'){
    const col=x.column,initial=nativeHeights(s,pos,col);x.initialHeights[col]=clone(initial);
    for(let row=5;row>=0;row--){
      const from=row*6+col,n=Math.min(clock.increment,initial[row]);
      if(n>0&&nativeMovable(s,from)){
        let destPos=pos[from]-n%16,destRow=row+Math.floor(n/16);
        while(destPos<0){destPos+=16;destRow++;}
        const to=destRow*6+col;
        if(destRow>5||to!==from&&(s.board[to].icon.kind!=='empty'||s.board[to].frozen||s.board[to].state.active||s.board[to].state.claimed))return block('native-gravity-placement-conflict',{from,to,displacement:n});
        if(to!==from||destPos!==pos[from]){
          const fromCloud=s.board[from].cloud,toCloud=s.board[to].cloud;
          [s.board[from],s.board[to]]=[s.board[to],s.board[from]];s.board[from].cloud=fromCloud;s.board[to].cloud=toCloud;
          [pos[from],pos[to]]=[pos[to],pos[from]];pos[to]=destPos;s.board[to].state.falling=true;
          x.trace.push({kind:'native-fall',from,to,position:destPos,displacement:n,model:'legacy-native-16-v1'});
        }
      }else if(n>0&&row===0&&s.board[from].icon.kind==='empty'){
        const rowSpace=1+Math.floor(n/16),rawPosition=16-n%16;
        for(let fedRow=rowSpace-1;fedRow>=0;fedRow--){const ordinal=x.requestsByColumn[col].length+1,to=fedRow*6+col;x.requestsByColumn[col].push({id:`${clock.invocationId}/c${col+1}/k${ordinal}`,column:col,ordinal,to,rawPosition,storedPosition:Math.min(rawPosition,15),displacement:n,initialHeight:initial[0],reservation:to<36?clone(s.board[to]):null});}
      }
    }
    x.column++;if(x.column===6)x.phase='wave-preflight';x.status='yield';return view();
  }
  if(x.phase==='wave-preflight'){
    const requests=x.requestsByColumn.flatMap(r=>r[x.waveOrdinal]?[r[x.waveOrdinal]]:[]);
    if(!requests.length){x.phase='maintenance';x.status='yield';return view();}
    // Admit the whole wave before a single cache departure, write or RNG draw.
    for(const r of requests){const c=s.board[r.to];if(!c||c.icon.kind!=='empty'||c.frozen||c.state.active||c.state.claimed||!equal(c,r.reservation))return block('native-cache-target-conflict',{requestId:r.id,to:r.to,reason:!c?'outside':c.state.claimed?'claimed target':c.frozen?'frozen target':c.state.active?'active target':c.icon.kind!=='empty'?'occupied target':'reservation changed'});}
    const wave=beginCacheWave(x.cache,{id:`${clock.invocationId}/wave${x.waveOrdinal+1}`,invocationId:clock.invocationId,requests});x.wave=wave.handle;
    for(const d of wave.departures){const r=requests.find(r=>r.id===d.id),c=s.board[r.to];c.icon=clone(d.icon);c.frozen=false;c.state.falling=true;pos[r.to]=r.storedPosition;x.trace.push({kind:'native-cache-insert',requestId:r.id,column:r.column,to:r.to,icon:clone(d.icon),position:r.storedPosition,sourcePosition:r.rawPosition,displacement:r.displacement,model:'native-agm-entry-projection-v1'});}
    x.departureTotal+=requests.length;x.waveOrdinal++;x.waveView=resumeCacheWave(x.wave,{kind:'inspect'});x.phase='wave-regeneration';x.status='yield';return view();
  }
  if(x.phase==='wave-regeneration'){
    x.waveView=resumeCacheWave(x.wave,{kind:'inspect'});
    if(x.waveView.status==='needs-draw'){x.status='needs-draw';return view();}
    x.wave=null;x.waveView=null;x.phase='wave-preflight';x.status='yield';return view();
  }
  if(x.phase==='maintenance'){
    const col=x.maintenanceColumn,post=nativeHeights(s,pos,col);x.postHeights[col]=post;
    for(let row=5;row>=0;row--){const i=row*6+col;if(!nativeMovable(s,i)){if(row===0&&s.board[i].icon.kind==='empty')x.minHeight=x.minHeight===null?post[row]:Math.min(x.minHeight,post[row]);continue;}
      if(s.board[i].state.falling&&post[row]===0){s.board[i].state.falling=false;x.boardChanged=true;x.trace.push({kind:'native-landed',index:i});}
      else if(post[row]>0){s.board[i].state.falling=true;x.minHeight=x.minHeight===null?post[row]:Math.min(x.minHeight,post[row]);}
    }
    x.maintenanceColumn++;if(x.maintenanceColumn===6)x.phase='exit';x.status='yield';return view();
  }
  if(x.phase==='exit'){
    x.nextBumpTime=x.minHeight===null?null:clock.timestamp+x.minHeight;x.lastGravityTime=x.minHeight===null?null:clock.timestamp;
    bindCacheInvocation(x.cache,clock.invocationId,true);x.status='complete';x.phase='complete';return view();
  }
  fail('native-cache-gravity-phase-required');
}
export const CUSTOM_CLOSURE_MODEL = 'hypothetical-stable-decision-v1';
export const CUSTOM_CLOSURE_ASSUMPTIONS = Object.freeze(['normal stable board and no pending operations permit input', 'at least one supported legal next swap is required', 'same-chain combo modifiers retire at this boundary', 'cross-action skill history is preserved']);
export const CUSTOM_PROGRAM_MODEL = 'hypothetical-disruptions-v1';
export const CUSTOM_PROGRAM_EVALUATION = 'counter-zero-after-transition-once-in-declaration-order-v1';
export const CUSTOM_PROGRAM_ASSUMPTIONS = Object.freeze(['hypothetical native-tick enemy schedule', 'listed steps execute once in declared order', 'move counters decrement after first combo unless direct Mega evolution stalls', 'skill counter intents apply before main score']);
export function validateCustomClosure(model) {
  if (!object(model) || model.id !== CUSTOM_CLOSURE_MODEL) {
    fail('decision-boundary-unresolved');
  }
  if (model.provenance?.kind !== 'custom' || typeof model.provenance.description !== 'string' ||
    !model.provenance.description.trim() || !equal(model.assumptions, CUSTOM_CLOSURE_ASSUMPTIONS))fail('custom-closure-assumptions-required');
}
export function validateCustomProgram(continuation, battle) {
  const p = continuation?.program;
  if (!['custom', 'program'].includes(continuation?.kind) || !object(p) || p.model !== CUSTOM_PROGRAM_MODEL) {
    fail('disruption-program-model-unresolved');
  }
  if (typeof p.id !== 'string' || !p.id.trim() || p.unit !== 'legacy-solver-tick' || p.phase !== battle.disruptionState.phase ||
    p.provenance?.kind !== 'custom' || typeof p.provenance.description !== 'string' || !p.provenance.description.trim() ||
    !equal(p.assumptions, CUSTOM_PROGRAM_ASSUMPTIONS) || !dense(p.steps))fail('custom-program-contract-required');
  if (p.evaluation !== CUSTOM_PROGRAM_EVALUATION) {
    fail('custom-program-evaluation-required');
  }
  const counters = battle.disruptionState.counters, ids = new Set();
  if (p.steps.length>128 || counters.length>36) {
    fail('program-size-safety-limit');
  }
  for (const c of counters) {
    if (!object(c) || typeof c.id !== 'string' || !c.id.trim() || ids.has(c.id) || c.kind !== 'moves' ||
      typeof c.visible !== 'boolean' || c.current?.state !== 'known' || c.max?.state !== 'known' ||
      !int(c.current.value) || !int(c.max.value) || c.current.value>c.max.value)fail('custom-program-counter-required');
    ids.add(c.id);
  }
  const seen = new Set();
  for (const st of p.steps) {
    if (!object(st) || Object.keys(st).some(k => !['id', 'phase', 'nextPhase', 'trigger', 'operations', 'resets'].includes(k)) ||
      typeof st.id !== 'string' || !st.id.trim() || seen.has(st.id) || !(typeof st.phase === 'string' &&
      st.phase.trim() || int(st.phase)) || !(typeof st.nextPhase === 'string' && st.nextPhase.trim() ||
      int(st.nextPhase)) || !object(st.trigger) || !dense(st.operations) || !dense(st.resets))fail('custom-program-step-required');
    if (st.operations.length>36 || st.resets.length>36) {
      fail('program-size-safety-limit');
    }
    seen.add(st.id);
    if (Object.keys(st.trigger).some(k => !({
      'native-time': ['kind', 'at'], 'counter-zero': ['kind', 'counterId'], goad: ['kind']
    }
    [st.trigger.kind]??[]).includes(k)) || !['native-time', 'counter-zero', 'goad'].includes(st.trigger.kind) ||
      st.trigger.kind === 'native-time' && !int(st.trigger.at) || st.trigger.kind === 'counter-zero' &&
      !ids.has(st.trigger.counterId))fail('custom-program-trigger-unresolved');
    for (const op of st.operations) {
      if (!object(op) || !['ordinary-erase', 'force-erase', 'uncloud', 'unfreeze'].includes(op.kind) || !dense(op.indices) ||
        !op.indices.length || op.indices.some(i => !int(i) || i>35) || new Set(op.indices).size !== op.indices.length ||
        Object.keys(op).some(k => !['kind', 'indices'].includes(k)))fail('custom-program-operation-unresolved');
    }
    for (const reset of st.resets) {
      const c = counters.find(c => c.id === reset?.counterId);
      if (!object(reset) || Object.keys(reset).some(k => !['counterId', 'value'].includes(k)) || !c || !int(reset.value) || reset.value>c.max.value) {
        fail('custom-program-reset-required');
      }
    }
  }
  return clone(p);
}
/** Unit-explicit inclusive horizon selector. Choosing the boundary does not
* certify action completion. Unknown clock alignment must be resolved before use.
*/
export function nextWindowEvent(events, { now, H, unit }) {
  if (!dense(events) || !int(now) || !int(H) || now>H || !['milliseconds', 'legacy-solver-tick'].includes(unit)) {
    fail('timeline-window-required');
  }
  for (const e of events) {
    if (!object(e) || !int(e.at) || e.at<now || e.unit !== undefined && e.unit !== unit)fail(e?.unit && e.unit !== unit?'timeline-unit-mismatch': 'timeline-event-time-required');
  }
  const next = [...events].sort((a, b) => a.at-b.at)[0];
  return next && next.at <= H?{
    kind: 'event', event: clone(next), at: next.at
  }
  : {
    kind: 'horizon', at: H, pending: !!next
  };
}
/** Per-column finite queues for the literal Java feeder. Initial sizes retain
* source hasMore semantics; an empty poll is a named source conflict, not AIR.
* Task3 static column-top-entry-v1 is intentionally a different ordering model.
*/
export function createNativeFeeder(sky, supports) {
  if (sky?.kind !== 'sequence' || sky.order !== 'legacy-column-feeder-v1' || !dense(sky.sequence)) {
    fail('dynamic-feeder-order-required');
  }
  if (sky.sequence.length>4096) {
    fail('feeder-size-safety-limit');
  }
  const columns = Array.from({
    length: 6
  }, () => []);
  for(const [ordinal, t] of sky.sequence.entries()) {
    if (!object(t) || !int(t.column) || t.column>5 || Object.keys(t).some(k => !['column', 'icon', 'state'].includes(k))) {
      fail('skyfall-token-unresolved');
    }
    if (!object(t.icon) || Object.keys(t.icon).some(k => !(t.icon.kind === 'pokemon'?['kind', 'pokemonId']: ['kind']).includes(k)) ||
      !['pokemon', 'rock', 'block', 'coin'].includes(t.icon.kind))fail('skyfall-icon-required');
    if (t.icon.kind === 'pokemon'?!supports.some(m => m.pokemonId === t.icon.pokemonId && m.reference?.id === t.icon.pokemonId): !supports.some(m => m.kind === t.icon.kind &&
      object(m.state)))fail('skyfall-support-unresolved');
    if (t.state !== undefined && (!object(t.state) || Object.keys(t.state).some(k => k !== 'legacyMetal') ||
      Object.hasOwn(t.state, 'legacyMetal') && (t.icon.kind !== 'block' || ![1, 2, 3, 4, 5, 'METAL'].includes(t.state.legacyMetal))))fail('skyfall-state-unresolved');
    if (t.icon.kind === 'block' && !Object.hasOwn(t.state??{}, 'legacyMetal')) {
      fail('skyfall-state-unresolved');
    }
    columns[t.column].push({
      ...clone(t), sourceOrdinal: ordinal
    });
  }
  return {
    model: 'legacy-column-feeder-v1', columns, initialSizes: columns.map(c => c.length)
  };
}
/** Restore a detached main-only arithmetic view. Replacement is a whitelist
* patch, never a whole returned-board assignment. The runtime supplies the
* actual module-owned capability only after validating crossing ownership.
*/
export function reconcileActivationBoard(real, view, result, match, capability) {
  const out = clone(result), state = out.combatState;
  if (!object(state) || !equal(state.combat?.claims, view.combat.claims) || !equal(state.combat?.activeEffects, view.combat.activeEffects)) {
    fail('crossing-projection-mutated');
  }
  const replacements = out.trace.filter(row => row.kind === 'replace');
  if (!replacements.length) {
    if (!equal(state.board, view.board)) {
      fail('crossing-projection-mutated');
    }
    state.board = clone(real.board);
    return out;
  }
  const invalid = () => fail('crossing-replacement-patch-invalid');
  if (result.status !== 'complete' || capability?.family !== 'board-effect' || capability.semantics?.effectModel?.kind !== 'replace') {
    invalid();
  }
  const expected = clone(view.board), restored = clone(real.board), seen = new Set(), spec = capability.semantics.effectModel;
  for (const row of replacements) {
    const i = row.index;
    if (!int(i) || i>35 || seen.has(i) || match.indices.includes(i) || row.ruleId !== capability.ruleId ||
      row.phase !== 'before-main-score' || row.claimsInvalidated !== true || !equal(row.before, real.board[i]))invalid();
    seen.add(i);
    const before = real.board[i], after = row.after, icon = after?.icon;
    if (before.state.active || before.state.claimed || before.state.falling || before.state.phase && before.state.phase !== 'normal' || !object(icon)) {
      invalid();
    }
    const replacementKind = spec.replacementKind??(row.ruleId === 'Blockify'?'block': 'pokemon');
    if (replacementKind === 'other-support') {
      const ids = real.team.members.slice(0, real.team.supportCount.value).map((m, slot) => m === '__empty__'?real.team.defaultSupports.find(x => x.slot === slot)?.member?.pokemonId: m.pokemonId);
      if (icon.kind !== 'pokemon' || icon.pokemonId === match.icon.pokemonId || !ids.includes(icon.pokemonId)) {
        invalid();
      }
    } else if (replacementKind === 'pokemon'?!equal(icon, match.icon): !equal(icon, {
      kind: replacementKind
    }))invalid();
    const patched = clone(before);
    patched.icon = clone(icon);
    delete patched.state.legacyMetal;
    if (icon.kind === 'block') {
      patched.state.legacyMetal = 'METAL';
    }
    if (!equal(patched, after)) {
      invalid();
    }
    expected[i] = clone(patched);
    restored[i] = clone(patched);
  }
  if (!equal(state.board, expected)) {
    invalid();
  }
  state.board = restored;
  return out;
}

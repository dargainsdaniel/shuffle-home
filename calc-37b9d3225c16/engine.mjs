/** One action, one bounded transition pipeline. Source-native conditional traces
* are not observed gameplay. Unsupported consumed mechanics block completion.
* createActionStepper.advance executes at most maxSteps transitions and cooperates
* with a CPU budget. Workers must yield a real task between advances: this pure
* module does not claim that a synchronous callback can receive queued cancel.
*/
import { validateAnalysis } from './schema.mjs';
import { RULES_VERSION, DATA_VERSION } from './rules/platforms.mjs';
import { legalSwap, applySwap, resolveBoardEvent, BOARD_MODEL_VERSION, createNativeCache, snapshotNativeCache, beginCacheWave, resumeCacheWave, bindCacheInvocation, commitCacheLifecycle, NATIVE_CACHE_MODEL, CACHE_PRIOR_MODEL, NATIVE_CACHE_EVIDENCE, nativeCacheEvidence } from './board.mjs';
import { orderedMatches, iconKey, MATCH_MODEL_VERSION } from './matches.mjs';
import { resolveSkill, resolveRegisteredShape, REGISTERED_SHAPE_MODEL, REGISTERED_SHAPE_EVIDENCE, SKILL_CAPABILITIES, attackPower, typeMultiplier, basicDamage, comboDamageMultiplier, SKILL_MODEL_VERSION, DAMAGE_MODEL_VERSION } from './skills.mjs';
import { resolveMega, captureMegaSkillEvents, MEGA_MODEL_VERSION, validateTaps, tapAllowance } from './megas.mjs';
import { TIMELINE_MODEL_VERSION, EventLedger, validateRegistries, projectRegistries, gravityDemand, advanceNativeGravity, createNativeFeeder, beginNativeCacheGravity, resumeNativeCacheGravity, snapshotNativeCacheGravity, reconcileActivationBoard, validateCustomClosure, validateCustomProgram, CUSTOM_PROGRAM_MODEL, clone, object, int, equal, fail } from './timeline.mjs';
import {selectTemporalPolicy,TEMPORAL_POLICY,TAP_PROFILE,CADENCE_PROFILE,TEMPORAL_POLICY_VERSION,nextBoundary,windowPolicy,inputAllowed,clockDiagnostics,rational} from './temporal-policy.mjs';
export const ENGINE_VERSION = 'shuffle-calc-engine-2026-10-16-v5';
const temporalFor=s=>s?.analysis?.timeline?.temporalProfile===TAP_PROFILE&&s?.analysis?.timeline?.cadenceProfile===CADENCE_PROFILE?TEMPORAL_POLICY:null;
export const PHYSICAL_SETTLEMENT_RULE=Object.freeze({id:'native-physical-source-settlement-v1',platform:'platform-neutral',source:'SimulationTask gravity/effect/claim drain',observed:false});
export const CURRENT_ACTION_CONTINUATION_RULE = Object.freeze({
  id: 'mobile-moves-current-action-continuation-v1',
  platform: 'Mobile',
  mode: 'moves',
  sourceModel: 'legacy-native-v1',
  humanAssertion: Object.freeze({
    reference: 'mobile-ko-cascade-human-assertion.json',
    sha256: 'b65008017ca96fc0126ec3442f91404197c2eb16e7c839ee332e0692a5eadab0',
    scope: 'An already-running Mobile move-stage cascade continues after HP reaches zero.'
  }),
  sourceAudit: Object.freeze({
    reference: 'reports/legacy-ko-continuation-source-audit.md',
    sha256: '378e0f076b5ee0ed0f5930590ae1f6ed78ce5c91f94cad6f5348d182362569a3',
    spans: 'SimulationTask290-325,378-384,1129-1154; SimulationState200-217',
    scope: 'Admitted current-action work continues independent of accumulated score or consumed final move; no battle outcome law.'
  }),
  observedGameTraces: 0
});
export const TERMINAL_EVALUATION_MODEL = Object.freeze({
  id: 'mobile-moves-after-source-settlement-v1',
  predicates: Object.freeze({victory:'HP0 within permitted moves',failure:'moves0 with HP remaining',
    evidence:'reports/mobile-terminal-predicate-source-research.md',sha256:'99cce05efd0343e81488fc6e19f30f38b5909c5cf43192f318d755440cc97606',
    victorySource:'https://www.poketoru.jp/howto/about.html#basic',failureSource:'https://www.poketoru.jp/faq.html'}),
  continuation: CURRENT_ACTION_CONTINUATION_RULE.id,
  evaluationPhase:'after fully supported source settlement; explicitly selected model choice, not observed game timing',
  finalMove:'evaluate disjoint HP0 / positive HP and moves0 predicates after admitted current action',
  enemy:'explicit known-none only', observedGameTraces:0
});
function terminalSelection(s){return temporalFor(s)?.terminal??s?.analysis?.timeline?.terminalModel??null;}
function continuationRuleFor(s) {
  if(temporalFor(s))return TEMPORAL_POLICY.terminal;
  return s.rules.platform === 'Mobile' && s.rules.mode === 'moves' &&
    s.analysis?.timeline?.model === 'legacy-native-v1' ? CURRENT_ACTION_CONTINUATION_RULE.id : null;
}
const known = value => ({
  state: 'known', value
}), na = () => ({
  state: 'not-applicable'
});
const versions = s => ({
  engineVersion: ENGINE_VERSION,
  temporalPolicy: temporalFor(s)?TEMPORAL_POLICY_VERSION:null,
  temporalProfile:temporalFor(s)?.id??null,
  cadenceProfile:temporalFor(s)?.cadence??null,
  registeredShapeModel: s?.analysis?.timeline?.context?.shapeModel === REGISTERED_SHAPE_MODEL ? REGISTERED_SHAPE_MODEL : null,
  terminalEvaluation: terminalSelection(s),
  currentActionContinuation: continuationRuleFor(s),
  rulesVersion: s?.rules?.rulesVersion,
  dataVersion: s?.provenance?.dataVersion,
  platform: s?.rules?.platform,
  timelineModel: TIMELINE_MODEL_VERSION,
  boardModel: BOARD_MODEL_VERSION,
  matchModel: MATCH_MODEL_VERSION,
  skillModel: SKILL_MODEL_VERSION,
  damageModel: DAMAGE_MODEL_VERSION,
  megaModel: MEGA_MODEL_VERSION,
  physicsModel: s?.analysis?.timeline?.gravityModel,
  skyfallModel: s?.continuation?.skyfall?.id??s?.continuation?.skyfall?.order??null,
  nativeCacheModel: s?.continuation?.skyfall?.id===NATIVE_CACHE_MODEL?NATIVE_CACHE_MODEL:null,
  disruptionModel: s?.continuation?.disruptions?.program?.model??s?.continuation?.disruptions?.kind,
  disruptionEvaluation: s?.continuation?.disruptions?.program?.evaluation??null,
  decisionModel: s?.analysis?.timeline?.decisionModel?.id??null
});
const phaseInventory = ['validation', 'clock-and-action-consumption', 'directed-swap', 'initial-obstacles', 'match-recognition', 'ordered-activation', 'skill-eligibility-and-rng', 'before-main-effects', 'main-score-and-hp', 'ordinary-gauge-and-evolution', 'after-main-effects', 'erase-and-layers', 'status-clock', 'dynamic-gravity', 'skyfall', 'cascades', 'disruption-program', 'chain-cleanup', 'decision-terminal-or-H'];
export const ACTION_PHASES = Object.freeze(phaseInventory);
function supports(s) {
  const t = s.team, out = [];
  for (let slot = 0; slot<t.supportCount.value; slot++) {
    out.push(t.members[slot] === '__empty__'?t.defaultSupports.find(x => x.slot === slot).member: t.members[slot]);
  }
  return [...out, ...t.nonSupports, ...(t.fifthSupport.state === 'known'?[t.fifthSupport.value]: [])];
}
function* pipeline(rt) {
  const { a }  = rt;
  const t = rt.s.analysis.timeline;
  if (!object(t) || t.model !== 'legacy-native-v1') {
    fail('timeline-model-required', 'analysis.timeline');
  }
  rt.temporal=selectTemporalPolicy(t);
  if(rt.temporal&&t.gravityModel!=='legacy-native-16-v1')fail('temporal-native-cadence-dependency-required');
  rt.context = clone(t.context);
  if (!object(rt.context) || rt.context.rulesVersion !== RULES_VERSION || rt.context.dataVersion !== DATA_VERSION ||
    rt.context.platform !== rt.s.rules.platform)fail('timeline-context-required');
  rt.s.combat = {
    claims: clone(t.claims),
    activeEffects: clone(t.activeEffects),
    phase: 'match-resolution',
    comboIndex: 1,
    chainId: rt.actionId+':chain:1',
    matchEventId: rt.actionId+':match:1',
    countPhase: 'before-main-score'
  };
  validateRegistries(rt.s);
  projectRegistries(rt.s);
  if (rt.s.combat.claims.length || rt.s.combat.activeEffects.length) {
    fail('starting-decision-pending-effects');
  }
  if (rt.s.board.some(c => c.state.falling || c.state.phase && c.state.phase !== 'normal')) {
    fail('starting-motion-state-unresolved');
  }
  if (rt.s.provenance.dataVersion !== DATA_VERSION) {
    fail('unsupported-data-version');
  }
  if (rt.s.continuation.disruptions.kind !== 'none') {
    rt.program = validateCustomProgram(rt.s.continuation.disruptions, rt.s.battle);
    rt.programDone = new Set();
    for(const [ordinal, step] of rt.program.steps.entries())if (step.trigger.kind === 'native-time')rt.capture({
      kind: 'custom-program-step', stepId: step.id
    }, step.trigger.at, rt.actionId+':program', ordinal);
    if (t.disruptionCounterId !== undefined)rt.s.combat.disruptionContext = {
      model: 'attributed-visible-move-counter-v1', counterId: t.disruptionCounterId, phase: rt.s.battle.disruptionState.phase, programId: rt.program.id
    };
  } else if (rt.s.battle.disruptionState.counters.length)fail('disruption-counter-phase-unresolved');
  if (object(t.decisionModel)) {
    validateCustomClosure(t.decisionModel);
  }
  if (rt.s.continuation.skyfall.kind === 'sequence' && rt.s.continuation.skyfall.order === 'legacy-column-feeder-v1') {
    rt.feeder = createNativeFeeder(rt.s.continuation.skyfall, supports(rt.s));
  }
  if(rt.s.continuation.skyfall.id===NATIVE_CACHE_MODEL){
    if(t.gravityModel!=='legacy-native-16-v1')fail('dynamic-gravity-model-required');
    rt.nativeCache=createNativeCache(rt.s.continuation.skyfall,supports(rt.s));
    const selected=rt.s.team.mega?rt.s.team.members[rt.s.team.mega.slot].pokemonId:null;
    if(rt.s.continuation.skyfall.parameters.cooldown.megaPokemonId!==selected)fail('native-cache-mega-binding-required');
  }
  if (rt.s.rules.mode === 'timed' && !rt.temporal) {
    fail('timed-clock-unresolved', 'battle.remainingTimeMs');
  }
  const tv = validateTaps(rt.s, a);
  if (!tv.ok) {
    const e = tv.issues[0];
    fail(e.code, e.path);
  }
  if(rt.temporal){
    const initialDemand=gravityDemand(rt.s,rt.feeder,rt.positions);
    if(initialDemand.moves.length||initialDemand.feederEntries.length||rt.nativeCache&&initialDemand.entries.length)fail('starting-decision-pending-gravity');
  }
  if (rt.s.rules.mode==='moves' && rt.s.battle.remainingMoves.value<1) {
    fail('starting-terminal-state-unresolved');
  }
  if (rt.s.battle.hpBar.value && rt.s.battle.remainingHP.value === 0) {
    fail('starting-terminal-state-unresolved');
  }
  if (!rt.temporal && terminalSelection(rt.s)!==null && (terminalSelection(rt.s)!==TERMINAL_EVALUATION_MODEL.id ||
    rt.s.rules.platform!=='Mobile' || !rt.s.battle.hpBar.value || rt.s.continuation.disruptions.kind!=='none' ||
    rt.s.battle.disruptionState.state!=='known' || rt.s.battle.disruptionState.counters.length))fail('terminal-model-applicability-unresolved');
  if(rt.s.skillHistory.values.shapeCarry!==null && rt.context.shapeModel===REGISTERED_SHAPE_MODEL)fail('initial-shape-carry-unbound');
  rt.continuationAdmitted = continuationRuleFor(rt.s) !== null;
  if(rt.temporal)rt.admitClock();
  if(rt.nativeCache)yield* rt.initializeCache();
  rt.s.combat.conditionPhase = 'after-action-consumption';
  rt.s.combat.movesBeforeConsumption = clone(rt.s.battle.remainingMoves);
  if(rt.s.rules.mode==='moves')rt.s.battle.remainingMoves.value--;
  if(rt.s.rules.mode==='moves')rt.log({
    kind: 'move-consumed', before: rt.s.combat.movesBeforeConsumption.value, after: rt.s.battle.remainingMoves.value
  });
  if (rt.s.rules.mode==='moves' && rt.s.battle.remainingMoves.value === 0 && !rt.continuationAdmitted) {
    fail('terminal-precedence-unresolved');
  }
  yield;
  const legal = legalSwap(rt.s, a);
  if (!legal.ok) {
    const e = legal.issues[0];
    fail(e.code, e.path);
  }
  if (rt.continuationAdmitted) {
    rt.log({ kind: 'current-action-continuation-admitted', rule: rt.temporal?.terminal??CURRENT_ACTION_CONTINUATION_RULE.id,
      inputRevision: rt.s.revision, initialHP: clone(rt.initialHP), movesBeforeConsumption: clone(rt.s.combat.movesBeforeConsumption) });
  }
  rt.s.board = applySwap(rt.s.board, a);
  [rt.tileIdentities[a.pickup],rt.tileIdentities[a.destination]]=[rt.tileIdentities[a.destination],rt.tileIdentities[a.pickup]];
  rt.log({
    kind: 'swap', pickup: a.pickup, destination: a.destination, elapsedMs: a.elapsedMs, nativeOrigin: rt.temporal?'modeled q25/3; wall starts at player decision':'after-swap; no wall-clock conversion'
  });
  yield;
  rt.recognize(true);
  yield;
  if (rt.s.board.some(c => c.icon.kind === 'block')) {
    const q = resolveBoardEvent(rt.s.board, {
      kind: 'legacy-block-tick', indices: [], phase: 'action-start'
    }, rt.context);
    requireLocal(q);
    rt.s.board = q.board;
    rt.logAll(q.trace);
    for (const e of q.pendingEvents) {
      rt.scheduleErase(e.indices, true, [], e.delay, 'block-expiry');
    }
    yield;
  }
  let first = true;
  while (true) {
    if (rt.matches.length && (first || rt.time >= rt.lastMatch+24)) {
      const row = rt.matches.shift();
      if (!rt.s.combat.claims.some(x => x.id === row.id)) {
        rt.log({
          kind: 'stale-match-rejected', claimId: row.id
        });
        yield;
        continue;
      }
      rt.s.combat.claims = rt.s.combat.claims.filter(x => x.id !== row.id);
      projectRegistries(rt.s);
      rt.activationClaim = clone(row);
      if (row.match.indices.some(i => iconKey(rt.s.board[i].icon) !== iconKey(row.match.icon))) {
        rt.log({
          kind: 'stale-match-rejected', claimId: row.id
        });
        yield;
        continue;
      }
      rt.s.combat.matchEventId = row.id;
      rt.s.combat.comboIndex = rt.chainCombos+1;
      const evolvedBefore = rt.s.battle.mega?.evolved;
      const match = {
        ...row.match,
        mega: rt.s.team.mega !== null && rt.s.battle.mega.evolved && row.match.icon.pokemonId === rt.s.team.members[rt.s.team.mega.slot].pokemonId
      };
      rt.log({
        kind: 'match-activation', match: clone(match), eventId: row.id, comboIndex: rt.s.combat.comboIndex
      });
      yield* rt.activate(match);
      if(rt.tapWindow)yield* rt.waitTapWindow();
      rt.lastMatch = rt.time;
      yield* rt.gravity('after-activation');
      if (first) {
        rt.initialStatus(evolvedBefore);
        yield* rt.initialCounters(evolvedBefore);
        rt.settleMoveClocks('initial-after-gravity-status');
        first = false;
        yield;
      } else rt.settleMoveClocks('later-match-no-second-action-clock');
      rt.recognize(false);
      yield;
    }
    if(rt.temporal)rt.requireNoMissedTap();
    rt.pauseThawChain();
    const event = rt.ledger.next(), comboTime = rt.matches.length?Math.max(rt.lastMatch+24, rt.time): Infinity;
    if (!event && comboTime === Infinity && rt.bumpTime === null) {
      yield* rt.gravity('drain-before-recognition');
      rt.recognize(false);
      if (rt.matches.length) {
        continue;
      }
      break;
    }
    const next = Math.min(event?.due??Infinity, comboTime, rt.temporal&&rt.bumpTime!==null?rt.time+1:rt.bumpTime??Infinity);
    if (next<rt.time) {
      fail('timeline-time-regression');
    }
    if(rt.temporal)yield* rt.advanceNativeBoundary(next);
    else rt.time = next;
    yield* rt.gravity(rt.temporal&&event?.due!==next&&comboTime!==next?'modeled-native-cadence':'before-effects');
    if (event && event.due === next) {
      const same = rt.ledger.pending().filter(x => x.due === next);
      // Claude 2026-10-30: with the player opt-in, simultaneous effects resolve in the order they were scheduled.
      if (same.length>1 && rt.context.simultaneousOrderModel === 'registration-sequence-v1') same.sort((a, b) => a.sequence-b.sequence);
      else if (same.length>1 && !same.every(x => x.payload.kind === 'custom-program-step') && !same.every(x => x.payload.kind === 'owned-thaw-release'))fail('simultaneous-event-order-unresolved', 'timeline', `No source-defined order for ${same.map(x=>x.payload.kind).join(',')}`);
      for (const due of same) {
        yield* rt.dispatch(due);
      }
      yield* rt.gravity('after-effects');
      rt.recognize(false);
      yield;
    } else {
      rt.recognize(false);
      yield;
    }
  }
  if(rt.temporal){yield* rt.finishTemporalAction();return;}
  if (rt.s.battle.hpBar.value && rt.s.battle.remainingHP.value === 0 || rt.s.battle.remainingMoves.value === 0) {
    if (!rt.continuationAdmitted) {
      fail('terminal-precedence-unresolved');
    }
    rt.recordSourceSettlement();
    if(terminalSelection(rt.s)===TERMINAL_EVALUATION_MODEL.id){yield* rt.closeTerminal();return;}
    fail('post-cascade-battle-outcome-unresolved');
  }
  if (rt.s.skillHistory.values.pendingChance !== null) {
    fail('chance-lifetime-unresolved');
  }
  rt.retireSourceShape();
  if (rt.s.skillHistory.values.shapeCarry !== null) {
    fail('shape-lifetime-unresolved');
  }
  yield* rt.close();
}
function requireLocal(q) {
  if (q.status !== 'complete') {
    const e = q.issues?.[0];
    fail(q.reason??e?.code??'local-transition-incomplete', e?.path, e?.message);
  }
}
class Runtime {
  constructor(s, a, options) {
    this.s = clone(s);
    this.a = clone(a);
    this.initialHP = clone(s.battle.remainingHP);
    this.continuationAdmitted = false;
    this.firstLethal = null;
    this.sourceSettlement = null;
    this.shapeFinished = [];
    this.shapeReceipt = null;
    this.options = options;
    this.versions = versions(s);
    this.actionId = JSON.stringify([s.id, s.revision, a]);
    this.pins = {
      scenarioId: s.id, inputRevision: s.revision, versions: this.versions, action: clone(a)
    };
    this.ledger = new EventLedger(this.pins);
    this.time = 0;
    this.temporal=null;this.wallUnits=0;this.nativeUnits=0;this.countdownUnits=null;this.timer0=false;
    this.tapWindow=null;this.tapOrdinal=0;this.ordinaryDirty=false;
    this.lastMatch = -24;
    this.chainCombos = 0;
    this.chainNumber = 1;
    this.trace = [];
    this.matches = [];
    this.nextMatch = 0;
    this.eventOrigin = 0;
    this.obligations = [];
    this.steps = 0;
    this.positions = Array(36).fill(0);
    this.bumpTime = null;
    this.lastGravityTime = null;
    this.nativeCache=null;
    this.nativeGravity=null;
    this.lastNativeGravity=null;
    this.nativeInvocation=0;
    this.lifecycleOrder=0;
    this.tileIdentities=s.board.map((c,i)=>c.icon.kind==='empty'?null:`${this.actionId}/initial-tile/${i}`);
    this.nextTileIdentity=0;
    this.matchedRemovalOwners=new Map();
    this.metrics = {
      partial: true,
      rankingEligible: false,
      rawDamage: 0,
      hpReduction: s.battle.hpBar.value?0: na(),
      lethalDamage: s.battle.hpBar.value?false: na(),
      combos: 0
    };
    this.rng = {
      attempted: [], committed: 0, populationEligible: false
    };
  }
  log(x) {
    this.trace.push({
      ...clone(x), time: {
        value: this.time, unit: 'legacy-solver-tick'
      }, ...(this.temporal?{wallTime:rational(this.wallUnits,3)}:{}), traceOrdinal: this.trace.length
    });
  }
  logAll(rows) {
    for (const row of rows) {
      this.log(row);
    }
  }
  admitClock() {
    if(!Number.isSafeInteger(this.a.elapsedMs*3))fail('temporal-arithmetic-overflow');
    if(this.s.rules.mode==='timed'){
      const remaining=this.s.battle.remainingTimeMs;
      if(remaining?.state!=='known'||!int(remaining.value))fail('timed-countdown-required');
      this.countdownUnits=remaining.value*3;
      if(!Number.isSafeInteger(this.countdownUnits)||!Number.isSafeInteger(this.a.elapsedMs*3))fail('temporal-arithmetic-overflow');
      if(this.a.elapsedMs>=this.s.analysis.windowMs.value)fail('action-horizon-input-cutoff');
      if(this.countdownUnits<=this.a.elapsedMs*3)fail('timer0-swap-admission');
      this.countdownUnits-=this.a.elapsedMs*3;
      this.s.battle.remainingTimeMs=known(this.countdownUnits/3);
    }
    this.wallUnits=this.a.elapsedMs*3;
    this.log({kind:'temporal-swap-admitted',policy:clone(this.temporal),clocks:clockDiagnostics(this.wallUnits,0,this.countdownUnits)});
  }
  advanceClocks(units,paused=false) {
    if(!Number.isSafeInteger(units)||units<this.wallUnits)fail('temporal-time-regression');
    const delta=units-this.wallUnits;this.wallUnits=units;
    if(!paused){
      this.nativeUnits+=delta;
      if(!Number.isSafeInteger(this.nativeUnits))fail('temporal-arithmetic-overflow');
      if(this.countdownUnits!==null){
        this.countdownUnits=Math.max(0,this.countdownUnits-delta);
        this.s.battle.remainingTimeMs=known(this.countdownUnits/3);
        if(this.countdownUnits===0&&!this.timer0){this.timer0=true;this.log({kind:'modeled-timer0-latched',causalDrainage:true});}
      }
    }
  }
  requireNoMissedTap() {
    const tap=this.a.taps[this.tapOrdinal];
    if(tap&&tap.atMs*3<=this.wallUnits)fail(this.timer0?'timer0-tap-input-cutoff':'tap-outside-live-window',`action.taps.${this.tapOrdinal}`);
  }
  *advanceNativeBoundary(next) {
    if(!Number.isSafeInteger(next)||next<this.time)fail('nonintegral-native-source-coordinate');
    const target=this.wallUnits+next*25-this.nativeUnits;
    const horizon=this.s.rules.mode==='timed'?this.s.analysis.windowMs.value:null;
    while(this.wallUnits<target){
      const input=this.a.taps[this.tapOrdinal];
      const boundary=nextBoundary({wallUnits:this.wallUnits,nativeUnits:this.nativeUnits,nextNative:next,inputMs:input?.atMs??null,
        horizonMs:horizon,countdownUnits:this.countdownUnits});
      if(!boundary)fail('temporal-boundary-unresolved');
      this.advanceClocks(boundary.units);
      if(boundary.kinds.includes('input')&&boundary.units<target)this.requireNoMissedTap();
      if(boundary.kinds.includes('H')&&boundary.units<target)fail('action-horizon-pending-work');
      if(boundary.units<target)yield;
    }
    this.time=next;
  }
  /** One paused window; yielding is computational only. On return the caller's
   * saved ordinary activation tail resumes at the held integral coordinate. */
  *waitTapWindow() {
    const horizon=this.s.rules.mode==='timed'?this.s.analysis.windowMs.value:null;
    while(this.tapWindow){
      const w=this.tapWindow,tap=this.a.taps[this.tapOrdinal];
      const boundary=nextBoundary({wallUnits:this.wallUnits,nativeUnits:this.nativeUnits,nextNative:Infinity,
        inputMs:tap?.atMs??null,deadlineUnits:w.deadlineUnits,horizonMs:horizon,countdownUnits:this.countdownUnits,paused:true});
      if(!boundary)fail('tap-window-boundary-unresolved');
      this.advanceClocks(boundary.units,true);
      let reason=null;
      if(this.timer0)reason='timer0';
      else if(boundary.kinds.includes('H'))reason='H';
      else if(boundary.kinds.includes('deadline'))reason='deadline';
      if(!reason&&boundary.kinds.includes('input')){
        if(!inputAllowed({wallUnits:this.wallUnits,window:w,countdownUnits:this.countdownUnits,horizonMs:horizon}))fail('tap-input-cutoff');
        const before=clone(this.s.board),occurrences=clone(this.tileIdentities),q=this.invoke(resolveMega,this.s,{kind:'mega-tap',continuation:w.continuation,target:tap.target,positions:this.positions},this.context);
        requireLocal(q);
        // No yield between detached whole preflight and complete local adoption.
        this.s=clone(q.combatState);this.syncOccurrences(before,'tap-local');
        for(const i of q.tapCommit.changed)this.positions[i]=0;
        this.ordinaryDirty||=q.tapCommit.changed.length>0;
        const receipts=q.tapCommit.removed.map(index=>({index,tileIdentity:occurrences[index]}));
        // The committed receipt carries the actual occurrence captured before sync.
        this.logAll(q.trace);this.log({kind:'tap-occurrence-receipts',operation:q.tapCommit.operation,receipts});
        w.continuation=clone(q.tapWindow);w.accepted=q.tapWindow.accepted;this.tapOrdinal++;
        if(w.accepted===w.maximum)reason='allowance';
        else {yield;continue;}
      }
      if(reason){
        const event={kind:'mega-tap-close',continuation:clone(w.continuation)},q=this.invoke(resolveMega,this.s,event,this.context);requireLocal(q);
        // Release pause once; adoption below installs the delayed force main owner.
        this.tapWindow=null;
        yield* this.acceptMega(q,{sourceEvent:event});
        this.log({kind:'tap-window-closed',...q.tapClosed,reason,pauseReleased:true,heldNative:this.time});
        return;
      }
    }
  }
  *finishTemporalAction() {
    if(this.a.taps[this.tapOrdinal])fail('tap-outside-live-window',`action.taps.${this.tapOrdinal}`);
    this.recordSourceSettlement();
    let terminal=this.s.battle.hpBar.value&&this.s.battle.remainingHP.value===0||this.s.rules.mode==='moves'&&this.s.battle.remainingMoves.value===0||this.timer0;
    if(!terminal&&this.s.rules.mode==='timed'){
      // All automatic work is represented by the drained ledger/program. The
      // explicit none case is a supported empty interval; unknown enemies guard.
      if(this.s.continuation.disruptions.kind!=='none'&&(!this.program||this.program.steps.some(st=>!this.programDone.has(st.id))))fail('timed-automatic-admission-classification-unresolved');
      const h=this.s.analysis.windowMs.value*3,target=this.countdownUnits===null?h:Math.min(h,this.wallUnits+this.countdownUnits);
      if(target<this.wallUnits)fail('action-horizon-pending-work');
      this.advanceClocks(target);terminal=this.timer0;
      this.log({kind:'modeled-settled-interval',through:rational(target,3),automatic:this.program?'declared-once-program-exhausted':'explicit-known-none'});
    }
    if(terminal){yield* this.closeTemporalTerminal();return;}
    yield* this.close();
  }
  *closeTemporalTerminal() {
    if(!this.s.battle.hpBar.value)fail('no-hp-terminal-capability-unavailable');
    this.recordSourceSettlement();this.retireSourceShape();
    if(this.s.skillHistory.values.pendingChance!==null||this.s.skillHistory.values.shapeCarry!==null||this.obligations.some(e=>e.kind!=='combo-modifier-clear-required'))fail('terminal-lifecycle-unresolved');
    for(const modifier of this.s.skillHistory.values.comboModifiers)if(modifier.chainId!==this.s.combat.chainId||modifier.lifetime!=='chain-end')fail('combo-chain-stale');
    this.s.skillHistory.values.comboModifiers=[];this.obligations=[];
    this.cacheLifecycle('chain-break',{chainId:this.s.combat.chainId,reason:'modeled causal action drained'});
    const kind=this.s.battle.remainingHP.value===0?'defeated':'stage-failed';
    this.log({kind:'modeled-terminal-evaluation',model:this.temporal.terminal,outcome:kind,remainingHP:clone(this.s.battle.remainingHP),timer0:this.timer0});
    const r=this.result(null);delete r.reason;r.status='complete';r.issues=[];r.pendingRequirements=[];r.metrics.partial=false;r.metrics.rankingEligible=true;r.rng.populationEligible=true;
    r.metrics.populationModel=this.temporal.terminal;r.metrics.populationConditions=this.populationConditions();
    r.terminal={kind,model:this.temporal.terminal,evaluationTime:rational(this.wallUnits,3),stageCleared:kind==='defeated',observed:false};r.provenance.kind='conditional-temporal-model';this.completed=r;yield;
  }
  invoke(fn, ...args) {
    const start = this.rng.attempted.length;
    const rng = typeof this.options.rng === 'function'?() => {
      const value = this.options.rng();
      this.rng.attempted.push({
        ordinal: this.rng.attempted.length, value, eventId: this.s.combat.matchEventId
      });
      return value;
    }
    : undefined;
    const q = fn(...args, rng);
    if (q.status === 'complete') {
      this.rng.committed += this.rng.attempted.length-start;
    }
    return q;
  }
  cacheLifecycle(kind,more={}) {
    if(!this.nativeCache)return;
    const order=this.lifecycleOrder++,receipt={kind,id:`${this.actionId}/lifecycle/${order}`,order,...more};
    commitCacheLifecycle(this.nativeCache,receipt);this.log({kind:'cache-lifecycle-committed',receipt,model:NATIVE_CACHE_EVIDENCE.lifecycle});
  }
  syncOccurrences(before,origin,matched=null) {
    for(let i=0;i<36;i++)if(iconKey(before[i].icon)!==iconKey(this.s.board[i].icon)){
      const tileIdentity=this.tileIdentities[i];
      if(this.s.board[i].icon.kind==='empty'){
        if(matched?.tiles.some(t=>t.index===i&&t.tileIdentity===tileIdentity)&&tileIdentity)this.cacheLifecycle('matched-removal',{tileIdentity,matchId:matched.matchId});
        this.tileIdentities[i]=null;
      }else this.tileIdentities[i]=`${this.actionId}/replacement/${origin}/${this.nextTileIdentity++}`;
    }
  }
  cacheDraw(requestId,eventId) {
    const sky=this.s.continuation.skyfall,p=sky.parameters,cursor=snapshotNativeCache(this.nativeCache).drawCursor;
    let value;
    if(p.entropy==='explicit-tape'){
      if(cursor>=p.draws.length)fail('native-cache-draws-exhausted');value=p.draws[cursor];
    }else{
      if(typeof this.options.rng!=='function')fail('native-cache-rng-required');value=this.options.rng();
    }
    const globalOrdinal=this.rng.attempted.length;
    this.rng.attempted.push({ordinal:globalOrdinal,value,eventId,requestId,consumer:NATIVE_CACHE_MODEL});
    return {id:`${this.actionId}/cache-draw/${cursor}`,requestId,ordinal:cursor,globalOrdinal,value,eventId};
  }
  *initializeCache() {
    if(snapshotNativeCache(this.nativeCache).initialization!==CACHE_PRIOR_MODEL)return;
    const id=`${this.actionId}/cache-prior`;bindCacheInvocation(this.nativeCache,id);
    const w=beginCacheWave(this.nativeCache,{id,invocationId:id,initialBottom:this.s.board.slice(0,6).map(c=>clone(c.icon)),requests:Array.from({length:6},(_,column)=>({id:`${id}/c${column+1}`,column}))});
    this.nativePrior=w.handle;
    for(let col=0;col<6;col++){
      const q=resumeCacheWave(w.handle,{kind:'inspect'}),receipt=this.cacheDraw(q.requestId,id),out=resumeCacheWave(w.handle,{kind:'draw',receipt});
      this.rng.committed++;this.log({...out.regenerations.at(-1),kind:'cache-prior-regenerate',prior:CACHE_PRIOR_MODEL});yield;
    }
    bindCacheInvocation(this.nativeCache,id,true);this.nativePrior=null;
  }
  invalidateClaims(indices) {
    const removed = this.s.combat.claims.filter(x => x.indices.some(i => indices.includes(i)));
    this.s.combat.claims = this.s.combat.claims.filter(x => !removed.includes(x));
    for (const claim of removed)this.log({
      kind: 'claim-invalidated', claim: clone(claim), wholeClaim: true
    });
    projectRegistries(this.s);
  }
  retainingOwner(index) {
    if (index<0) {
      return false;
    }
    const owners = this.s.combat.activeEffects.filter(x => x.indices.includes(index));
    if (!owners.length) {
      return false;
    }
    const records = this.ledger.pendingView();
    return owners.every(owner => owner.kind === 'erase' && owner.operation?.kind === 'owned-erase' &&
      owner.operation.role === 'main' && !owner.operation.force && owner.operation.retained.includes(index) &&
      owner.operation.inputRevision === this.s.revision && records.some(row => row.payload.ownerId === owner.id &&
      equal(row.payload, owner.operation)));
  }
  activationView(match) {
    const view = clone(this.s);
    this.projectedActivation = false;
    if (this.isRegisteredShape(match))return view;
    const crossing = match.indices.some(i => this.s.board[i].state.claimed || this.s.board[i].state.active);
    if (!crossing) {
      return view;
    }
    validateRegistries(this.s);
    const own = this.activationClaim;
    if (!own || own.id !== this.s.combat.matchEventId || own.inputRevision !== this.s.revision ||
      own.chainId !== this.s.combat.chainId || own.model !== TIMELINE_MODEL_VERSION || !equal(own.match.indices, match.indices) ||
      !equal(own.match.icon, match.icon))fail('crossing-origin-stale');
    const member = supports(this.s).find(m => m.pokemonId === match.icon.pokemonId),
    cap = SKILL_CAPABILITIES.find(c => c.ruleId === member?.activeSkill.id && c.platform === this.s.rules.platform && c.rulesVersion === RULES_VERSION && c.modelVersion === SKILL_MODEL_VERSION);
    const families = ['ordinary', 'hp-override', 'status-application', 'remaining-condition', 'successful-streak', 'count-additive', 'chain-type-modifier', 'disruption-suppression-intent', 'disruption-reset-intent', 'disruption-program-event-only', 'gauge-event-only', 'declared-recipient-chance', 'board-effect'];
    if (match.mega || !families.includes(cap?.family) || this.s.skillHistory.values.pendingChance !== null ||
      this.s.skillHistory.values.shapeCarry !== null && !this.validShapeRecipient(match, cap))fail('crossing-skill-adapter-unresolved');
    const captures = [];
    for (const i of match.indices) {
      for(const claim of this.s.combat.claims.filter(x => x.indices.includes(i))) {
        const recognized = this.matches.find(x => x.id === claim.id);
        if (!recognized || !equal(recognized, claim) || claim.match.orientation === match.orientation ||
          claim.inputRevision !== this.s.revision || claim.chainId !== this.s.combat.chainId)fail('crossing-foreign-claim-unresolved');
        captures.push(clone(claim));
      }
      if (this.s.board[i].state.active && !this.retainingOwner(i)) {
        fail('crossing-active-owner-unresolved');
      }
      view.board[i].state.claimed = false;
      view.board[i].state.active = false;
    }
    this.projectionCapability = cap;
    this.projectedActivation = true;
    this.log({
      kind: 'ordinary-activation-projection',
      family: cap.family,
      matchEventId: own.id,
      originalFrozen: match.indices.filter(i => this.s.board[i].frozen),
      remainingClaims: captures,
      source: 'ActivateComboEffect62-105; EraseComboEffect66-92',
      scope: 'read-only arithmetic; physical flags restored'
    });
    return view;
  }
  recognize(initial) {
    // Detached recognition view excludes active icons. Explicit registries retain
    // their authority; no execution state flag is erased to bypass a handler.
    const board = clone(this.s.board);
    board.forEach((c, index) => {
      if (c.state.active && !this.retainingOwner(index)) {
        c.icon = {
          kind: 'empty'
        };
        c.state = {};
      }
      c.frozen = c.icon.kind === 'empty'?false: c.frozen;
      c.state.active = false;
      c.state.claimed = false;
    });
    const list = orderedMatches(board, initial?this.a: null, {
      ...this.context,
      supports: supports(this.s),
      megaPokemonId: this.s.team.mega && this.s.battle.mega.evolved?this.s.team.members[this.s.team.mega.slot].pokemonId: null
    });
    const signature = m => JSON.stringify([m.icon, m.indices, m.orientation]);
    const available = new Set(list.map(signature));
    for (const old of this.matches) {
      if (!available.has(signature(old.match)))this.invalidateClaims(old.indices);
    }
    const oldByKey = new Map(this.matches.filter(x => this.s.combat.claims.some(c => c.id === x.id)).map(x => [signature(x.match), x]));
    this.matches = list.map(match => {
      const old = oldByKey.get(signature(match));
      if (old) {
        return old;
      }
      const id = this.actionId+':match:'+ ++this.nextMatch, row = {
        id,
        indices: clone(match.indices),
        match,
        inputRevision: this.s.revision,
        chainId: this.s.combat.chainId,
        model: TIMELINE_MODEL_VERSION
      };
      this.s.combat.claims.push(clone(row));
      return row;
    });
    projectRegistries(this.s);
    this.log({
      kind: 'matches-recognized', matches: this.matches.map(x => clone(x.match))
    });
  }
  capture(e, delay = 0, origin = null, ordinal = 0) {
    return this.ledger.capture(e, {
      due: this.time+delay, origin: origin??this.actionId+':emission:'+ ++this.eventOrigin, ordinal, combat: {
        chainId: this.s.combat.chainId, matchEventId: this.s.combat.matchEventId, comboIndex: this.s.combat.comboIndex
      }
    });
  }
  scheduleErase(indices, force, retained = [], delay = 82, role = 'main') {
    if (role !== 'main' || force) {
      this.invalidateClaims(indices);
    }
    const id = this.actionId+':erase:'+ ++this.eventOrigin;
    const persist = [...new Set([...retained, ...indices.filter(i => this.s.board[i].frozen)])];
    const event = {
      kind: 'owned-erase', ownerId: id, indices: clone(indices), force, retained: persist, role, inputRevision: this.s.revision
    };
    if(role==='main')this.matchedRemovalOwners.set(id,{matchId:this.s.combat.matchEventId,tiles:indices.map(index=>({index,tileIdentity:this.tileIdentities[index]}))});
    for (const i of indices)if (this.s.board[i].frozen) {
      this.s.board[i].frozen = false;
      this.log({
        kind: 'erase-init-thaw', index: i
      });
    }
    this.s.combat.activeEffects.push({
      id, kind: 'erase', indices: clone(indices), operation: clone(event)
    });
    projectRegistries(this.s);
    this.capture(event, delay);
    this.log({
      kind: 'erase-scheduled', indices, force, retained: persist, due: this.time+delay, role
    });
  }
  adjacentRocks(indices, force, retained) {
    const rocks = new Set();
    for (const i of indices)if (force || !retained.includes(i))for (const n of [i%6?i-1: -1, i%6<5?i+1: -1, i >= 6?i-6: -1, i<30?i+6: -1]) {
      if (n<0) {
        continue;
      }
      const c = this.s.board[n];
      if (c.icon.kind === 'rock' && !c.state.active && !c.state.claimed && !c.state.falling) {
        rocks.add(n);
      }
    }
    return [...rocks].sort((a, b) => a-b);
  }
  scheduleMainErase(indices, force, retained) {
    const rocks = this.adjacentRocks(indices, force, retained);
    this.scheduleErase(indices, force, retained, 82, 'main');
    if (rocks.length) {
      this.scheduleErase([...rocks].sort((a, b) => a-b), true, [], 85, 'rock-adjacency');
    }
  }
  scheduleThaw(indices, delay) {
    this.invalidateClaims(indices);
    const id = this.actionId+':thaw:'+ ++this.eventOrigin;
    const event = {
      kind: 'owned-thaw-release', ownerId: id, indices: clone(indices), inputRevision: this.s.revision
    };
    this.s.combat.activeEffects.push({
      id, kind: 'thaw', indices: clone(indices), operation: clone(event)
    });
    projectRegistries(this.s);
    this.capture(event, delay);
  }
  initialStatus(beforeEvolved) {
    const status = this.s.battle.status;
    if (status.kind === 'none') {
      return;
    }
    if (this.s.battle.mega?.evolved !== beforeEvolved) {
      this.log({
        kind: 'initial-status-stall', source: 'SimulationTask265-275; native evolved-state comparison'
      });
      return;
    }
    if (status.duration?.state !== 'known' || !int(status.duration.value, 1)) {
      fail('status-duration-required');
    }
    const before = status.duration.value;
    status.duration.value--;
    if (!status.duration.value) {
      this.s.battle.status = {
        kind: 'none', duration: na()
      };
      this.log({
        kind: 'status-expired', before
      });
    }
    else this.log({
      kind: 'status-decrement', before, after: status.duration.value
    });
    this.obligations = this.obligations.filter(e => e.kind !== 'status-clock-required');
  }
  recordSourceSettlement() {
    this.requireCounterCoverage();
    const demand = gravityDemand(this.s, this.feeder, this.positions);
    if (this.readyCounterSteps().length || this.ledger.pendingView().length || this.matches.length ||
      this.bumpTime !== null || demand.moves.length || demand.feederEntries.length ||
      this.s.combat.claims.length || this.s.combat.activeEffects.length ||
      this.s.board.some(c => c.state.falling || c.state.phase && c.state.phase !== 'normal')) {
      fail('source-settlement-pending-mechanics');
    }
    const settlement = {
      rule: PHYSICAL_SETTLEMENT_RULE.id,
      currentActionContinuation: continuationRuleFor(this.s),
      time: { value: this.time, unit: 'legacy-solver-tick' },
      scope: 'source event queues and physical cascade work settled; separate evaluator owns battle outcome',
      inputRevision: this.s.revision,
      remainingHP: clone(this.s.battle.remainingHP),
      remainingMoves: clone(this.s.battle.remainingMoves),
      observed: false
    };
    if(!equal(this.sourceSettlement,settlement)){
      this.sourceSettlement=settlement;
      this.log({ kind: 'source-action-settled', ...clone(this.sourceSettlement) });
    }
  }
  commitScore(q, sourceEvent = { kind: 'main-score', eventId: this.s.combat.matchEventId }) {
    const damage = q.damage;
    if (!damage) {
      return;
    }
    const beforeHP = this.s.battle.hpBar.value ? this.s.battle.remainingHP.value : null;
    if(this.temporal&&!Number.isSafeInteger(this.metrics.rawDamage+damage.raw))fail('temporal-score-overflow');
    this.metrics.rawDamage += damage.raw;
    if (this.s.battle.hpBar.value) {
      // Realized HP is a separate capped ledger, never Java's fixed input-HP formula.
      const reduction = Math.min(beforeHP, damage.raw);
      this.s.battle.remainingHP = known(beforeHP - reduction);
      this.metrics.hpReduction += reduction;
      this.metrics.lethalDamage = this.s.battle.remainingHP.value === 0;
    }
    for(const row of q.trace.filter(x => ['damage', 'mega-score', 'ordinary-main-score'].includes(x.kind) || x.phase === 'main-score' && x.raw !== undefined))this.log({
      ...row, sourceKind: row.kind, kind: row.phase === 'main-score'?'damage': row.kind
    });
    if (this.s.battle.hpBar.value && this.s.battle.remainingHP.value === 0) {
      if (!this.continuationAdmitted) {
        fail('terminal-precedence-unresolved');
      }
      if (this.firstLethal === null && beforeHP > 0) {
        this.firstLethal = {
          rule: this.temporal?.terminal??CURRENT_ACTION_CONTINUATION_RULE.id,
          inputRevision: this.s.revision,
          chainId: this.s.combat.chainId,
          matchEventId: this.s.combat.matchEventId,
          sourceEvent: clone(sourceEvent),
          time: { value: this.time, unit: 'legacy-solver-tick' },
          beforeHP, afterHP: 0, raw: damage.raw, cumulativeRaw: this.metrics.rawDamage,
          evidence: clone(this.temporal??CURRENT_ACTION_CONTINUATION_RULE),
          observed: false
        };
        this.log({ kind: 'first-lethal-score', ...clone(this.firstLethal) });
      }
    }
  }
  *boardIntent(e) {
    this.log({
      ...e, operationKind: e.kind, kind: 'board-effect-dispatched'
    });
    if (e.kind === 'ordinary-erase' || e.kind === 'force-erase') {
      const delay = ['Rock Break', 'Rock Break+', 'Rock Break++', 'Rock Shot', 'Rock Shot α'].includes(e.ruleId)?85: 82;
      this.scheduleErase(e.indices, e.kind === 'force-erase', [], delay, 'skill');
    } else{
      if (e.kind === 'unfreeze') {
        this.invalidateClaims(e.indices);
      }
      const q = resolveBoardEvent(this.s.board, e, this.context);
      requireLocal(q);
      this.s.board = q.board;
      this.logAll(q.trace);
      for (const p of q.pendingEvents) {
        if (p.kind === 'legacy-thaw-release')this.scheduleThaw(p.indices, p.delay);
      else fail('board-pending-event-unresolved');
      }
    }
    yield;
  }
  *activate(match) {
    const frozen = match.indices.filter(i => this.s.board[i].frozen),
    persistence = [...new Set([...frozen, ...match.indices.filter(i => this.s.board[i].state.claimed)])];
    if (frozen.length === match.length) {
      for (const i of frozen) {
        this.s.board[i].frozen = false;
      }
      this.scheduleThaw(frozen, this.temporal&&match.mega&&tapAllowance(this.s.team.mega?.name)>0?82:83);
      this.log({
        kind: 'all-frozen-match', indices: frozen
      });
      yield;
      return;
    }
    if(this.shapeFinished.length && this.shapeReceipt?.modifierPresent===false && (match.mega||match.icon.kind==='coin'))fail('shape-finished-action-recipient-unresolved');
    const committedBeforeActivation = this.rng.committed;
    if(this.s.skillHistory.values.shapeCarry!==null && this.shapeReceipt && !this.validShapeRecipient(match))fail('shape-recipient-adapter-unresolved');
    const localInput = this.activationView(match);
    if (this.program) {
      localInput.continuation.disruptions.kind = 'program';
    }
    const member = match.icon.kind==='pokemon'?supports(this.s).find(m => m.pokemonId === match.icon.pokemonId):null;
    let q;
    if (!match.mega && member?.activeSkill.id === 'Good Luck') {
      if (this.s.skillHistory.values.pendingChance !== null || this.s.skillHistory.values.shapeCarry !== null ||
        this.s.combat.comboIndex === 1 && this.s.skillHistory.values.successfulStreak>0)fail('good-luck-history-retirement-unresolved');
      const damage = this.resumeOrdinary(match), state = clone(this.s);
      if (state.battle.hpBar.value) {
        state.battle.remainingHP.value -= damage.hpReduction;
      }
      q = {
        status: 'complete', scope: 'skill-transition', inputRevision: this.s.revision, versions: {
          platform: this.context.platform,
          rulesVersion: RULES_VERSION,
          dataVersion: DATA_VERSION,
          skillModel: SKILL_MODEL_VERSION,
          damageModel: DAMAGE_MODEL_VERSION
        }, combatState: state, damage, trace: [{
          kind: 'outside-output-effect', ruleId: 'Good Luck', source: 'Task2/4 reviewed item-drop exclusion'
        }, {
          kind: 'damage', phase: 'main-score', ...damage
        }], pendingEvents: [{
          kind: 'ordinary-erase', indices: clone(match.indices), phase: 'main-score-scheduling', scope: 'board-event'
        }]
      };
    } else if(this.isRegisteredShape(match))q=this.invoke(resolveRegisteredShape,localInput,match,this.context,{model:REGISTERED_SHAPE_MODEL,origin:this.activationClaim,pendingOperations:this.ledger.pending().map(x=>x.payload)});
    else q = this.invoke(resolveSkill, localInput, match, this.context);
    // Inspect the reviewed atomic result once. An inactive HP skill remains an
    // ordinary-score branch; an activated post-lethal HP formula has no admitted
    // read-point law. Do not publish its score/history/trace or rerun its draw.
    if (this.firstLethal && q.status === 'complete' && q.activation?.activated &&
      SKILL_CAPABILITIES.some(c => c.ruleId === member?.activeSkill.id && c.platform === this.s.rules.platform && c.family === 'hp-override')) {
      this.rng.committed = committedBeforeActivation;
      fail('post-lethal-hp-read-unresolved');
    }
    if (this.projectedActivation) {
      q = reconcileActivationBoard(this.s, localInput, q, match, this.projectionCapability);
    }
    requireLocal(q);
    if (this.program) {
      q.combatState.continuation.disruptions = clone(this.s.continuation.disruptions);
    }
    const oldHP = clone(this.s.battle.remainingHP);
    const beforeSkillBoard=clone(this.s.board);
    this.s = clone(q.combatState);
    this.syncOccurrences(beforeSkillBoard,'skill');
    this.s.battle.remainingHP = oldHP;
    // Local diagnostics and already-installed status/history/replacement precede
    // score commit; score is never recomputed or activation replayed here.
    this.logAll(q.trace.filter(x => !(x.phase === 'main-score' && x.raw !== undefined) && x.kind !== 'damage' && x.kind !== 'shape-carry-consumed'));
    for(const row of q.trace.filter(x => x.kind === 'replace'))this.invalidateClaims([row.index]);
    const pending = q.pendingEvents;
    if (q.inputRevision !== this.s.revision || q.versions.rulesVersion !== RULES_VERSION ||
      q.versions.dataVersion !== DATA_VERSION || q.versions.skillModel !== SKILL_MODEL_VERSION ||
      q.versions.damageModel !== DAMAGE_MODEL_VERSION)fail('skill-result-capture-stale');
    const origin = this.actionId+':skill-result:'+ ++this.eventOrigin;
    const rows = pending.map((e, ordinal) => this.capture(e, 0, origin, ordinal));
    const discharged = new Set();
    const discharge = e => {
      const ordinal = pending.indexOf(e);
      if (discharged.has(ordinal)) {
        fail('event-duplicate-discharge');
      }
      this.ledger.dispatch(rows[ordinal], this.pins);
      discharged.add(ordinal);
      this.log({
        kind: 'skill-event-dispatched',
        eventKind: e.kind,
        eventKey: rows[ordinal].key,
        ordinal,
        inputRevision: q.inputRevision,
        sourceVersions: clone(q.versions),
        chainId: this.s.combat.chainId,
        matchEventId: this.s.combat.matchEventId
      });
    };
    const captured = this.s.team.mega && pending.some(e => ['mega-gauge-increment', 'ordinary-matched-gauge-required'].includes(e.kind))?captureMegaSkillEvents(q, this.context): null;
    if (captured) {
      requireLocal(captured);
    }
    for(const e of pending.filter(e => e.phase === 'before-main-score' && e.scope === 'board-event')) {
      discharge(e);
      yield* this.boardIntent(e);
    }
    if (pending.some(e => e.kind === 'mega-match-required')) {
      discharge(pending.find(e => e.kind === 'mega-match-required'));
      yield* this.mega({
        kind: 'mega-match', match, eventId: this.s.combat.matchEventId
      });
      return;
    }
    if (pending.some(e => e.kind === 'coin-match-required')) {
      discharge(pending.find(e => e.kind === 'coin-match-required'));
      // Species.COIN has PkmType.NONE: every target table's NONE column is0.
      // This is explicit source zero damage, not a missing arithmetic fallback.
      this.metrics.combos++;
      this.chainCombos++;
      this.log({
        kind: 'coin-score', raw: 0, hpReduction: 0, source: 'Species62; PkmType23-46,71-72'
      });
      this.scheduleMainErase(match.indices, false, persistence);
      this.log({
        kind: 'coin-gold', amount: 200*match.length-500, source: 'Effect6586-6602', outsideDamageOutput: true
      });
      if (discharged.size !== pending.length) {
        fail('coin-pending-event-unresolved');
      }
      yield;
      return;
    }
    for(const e of pending.filter(e => e.kind === 'disruption-intent')) {
      discharge(e);
      yield* this.counterIntent(e);
    }
    if (pending.some(e => e.kind === 'main-score-after-disruption-required')) {
      discharge(pending.find(e => e.kind === 'main-score-after-disruption-required'));
      q.damage = this.resumeOrdinary(match);
      q.combatState.battle.remainingHP = this.s.battle.hpBar.value?known(this.s.battle.remainingHP.value-q.damage.hpReduction): na();
      q.trace.push({
        kind: 'damage', phase: 'main-score', ...clone(q.damage)
      });
    }
    if (captured?.events.some(e => e.kind === 'mega-gauge-increment')) {
      this.metrics.combos++;
      this.chainCombos++;
      let appliedGauge;
      for (const e of captured.events) {
        discharge(pending[e.sourceCapture.ordinal]);
        const event = e.kind === 'main-score-after-gauge-required'?{
          ...e, appliedGauge
        }
        : e;
        const z = this.invoke(resolveMega, this.s, event, this.context);
        requireLocal(z);
        if (z.appliedGauge) {
          appliedGauge = clone(z.appliedGauge);
        }
        yield* this.acceptMega(z, {
          ignoreReminder: e.kind === 'mega-gauge-increment', sourceEvent: event
        });
      }
    } else{
      this.metrics.combos++;
      this.chainCombos++;
      this.commitScore(q, { kind: 'skill-main-score', resultOrigin: origin });
      yield;
      if (this.s.team.mega) {
        const e = captured?.events[0]??{
          kind: 'ordinary-matched-gauge', match, scoreAlreadyResolved: true
        };
        if (captured) {
          discharge(pending[e.sourceCapture.ordinal]);
        }
        const z = this.invoke(resolveMega, this.s, e, this.context);
        requireLocal(z);
        yield* this.acceptMega(z);
      }
      for (const i of frozen) {
        this.s.board[i].frozen = false;
      }
      const mainErase = pending.find(e => e.phase === 'main-score-scheduling');
      if (mainErase) {
        discharge(mainErase);
      }
      this.scheduleMainErase(match.indices, false, persistence);
    }
    for (const e of pending) {
      if (e.scope === 'board-event' && e.phase === 'after-main-score') {
        discharge(e);
        yield* this.boardIntent(e);
      }
      else if (['status-clock-required', 'combo-modifier-clear-required', 'chance-consumption-required'].includes(e.kind)) {
        discharge(e);
        this.obligations.push(clone(e));
      }
      // Already dispatched at the explicit custom phase.
    }
    if (discharged.size !== pending.length) {
      fail('skill-pending-event-unresolved');
    }
    this.finishShapeMain(q);
    this.logAll(q.trace.filter(x => x.kind === 'shape-carry-consumed'));
  }
  *acceptMega(q, {
    ignoreReminder = false, sourceEvent
  }  = {}) {
    const oldHP = clone(this.s.battle.remainingHP);
    // Preserve the unsupported-platform early boundary without allowing an
    // admitted lethal commit to fall through and score the same result twice.
    if (q.damage && this.s.battle.hpBar.value && q.combatState.battle.remainingHP.value === 0 && !this.continuationAdmitted) {
      this.commitScore(q, sourceEvent);
      return;
    }
    const beforeBoard=clone(this.s.board);
    this.s = clone(q.combatState);
    this.syncOccurrences(beforeBoard,'mega',sourceEvent?.kind==='mega-erase'?this.matchedRemovalOwners.get(sourceEvent.ownerId):null);
    if (q.damage) {
      this.s.battle.remainingHP = oldHP;
      if(q.scoreReceipts){
        for(const receipt of q.scoreReceipts){
          this.commitScore({damage:{raw:receipt.raw},trace:[]},{...sourceEvent,role:receipt.role});
          this.log({kind:'tap-score-receipt',...receipt,ownerId:sourceEvent.continuation.ownerId,hpAfter:clone(this.s.battle.remainingHP)});
        }
      }else this.commitScore(q, sourceEvent);
    }
    this.logAll(q.trace.filter(x => !['damage', 'mega-score', 'ordinary-main-score'].includes(x.kind)));
    for(const [ordinal, e] of q.pendingEvents.entries()) {
      if (e.kind === 'mega-repeat' || e.kind === 'mega-erase') {
        if(e.kind==='mega-erase'&&e.role==='main')this.matchedRemovalOwners.set(e.ownerId,{matchId:this.s.combat.matchEventId,tiles:e.indices.map(index=>({index,tileIdentity:this.tileIdentities[index]}))});
        this.capture(e, e.delay.value, this.actionId+':mega:'+ ++this.eventOrigin, ordinal);
        if (e.kind === 'mega-erase' && e.role === 'main') {
          const rocks = this.adjacentRocks(e.indices, e.force, e.retained);
          if (rocks.length) {
            this.scheduleErase(rocks, true, [], 85, 'rock-adjacency');
          }
        }
      }
      else if (e.kind === 'thaw-delay-required')this.scheduleThaw(e.indices, (e.delay?.value??0)+1);
      else if (e.kind === 'gravity-match-recognition-required')this.log({
        kind: 'post-erase-gravity-request', dispatch: 'same pipeline gravity phase before next activation'
      });
      else if (e.kind === 'main-score-after-gauge-required' && ignoreReminder)this.log({
        kind: 'linked-gauge-score-reminder', discharge: 'captured-E11'
      });
      else if (e.kind === 'mega-evolution-clock-required')this.obligations.push(clone(e));
      else if (e.kind === 'combo-modifier-clear-required')this.obligations.push(clone(e));
      else fail('mega-pending-event-unresolved', 'pendingEvents', e.kind);
    }
    if(q.tapWindow&&sourceEvent?.kind==='mega-match'){
      this.tapWindow={...windowPolicy(this.wallUnits,q.tapWindow.maximum,this.timer0),continuation:clone(q.tapWindow)};
      this.log({kind:'tap-window-opened',ownerId:q.tapWindow.ownerId,deadline:rational(this.tapWindow.deadlineUnits,3),pause:'ordinary/countdown',storedTail:'after-activation'});
    }
    if(this.temporal&&sourceEvent?.kind==='mega-erase'&&sourceEvent.role==='main')this.log({kind:'erase-complete',indices:sourceEvent.indices,ownerId:sourceEvent.ownerId,retained:[]});
    yield;
  }
  *mega(e) {
    const q = this.invoke(resolveMega, this.s, e, this.context);
    requireLocal(q);
    if(e.kind==='mega-match'&&q.comboIncrement>0)this.cacheLifecycle('activation',{activationId:e.eventId});
    if (q.comboIncrement) {
      this.metrics.combos += q.comboIncrement;
      this.chainCombos += q.comboIncrement;
    }
    yield* this.acceptMega(q, { sourceEvent: e });
  }
  *dispatch(row) {
    if(this.timer0&&row.payload.kind==='custom-program-step')fail('timer0-enemy-admission-classification-unresolved');
    if (this.firstLethal && row.payload.kind === 'custom-program-step') {
      fail('post-lethal-enemy-order-unresolved');
    }
    const e = this.ledger.dispatch(row, this.pins);
    this.log({
      kind: 'event-dispatched', eventKey: row.key, eventKind: e.kind, origin: row.origin, ordinal: row.ordinal
    });
    if (e.kind === 'custom-program-step') {
      yield* this.programStep(e.stepId);
      return;
    }
    if (e.kind.startsWith('mega-')) {
      Object.assign(this.s.combat, row.combat);
      yield* this.mega(e);
      return;
    }
    const owner = this.s.combat.activeEffects.find(x => x.id === e.ownerId);
    if (!owner || !equal(owner.operation, e) || e.inputRevision !== this.s.revision) {
      fail('event-owner-operation-stale');
    }
    this.s.combat.activeEffects = this.s.combat.activeEffects.filter(x => x.id !== owner.id);
    projectRegistries(this.s);
    if (e.kind === 'owned-thaw-release') {
      this.log({
        kind: 'thaw-released', indices: e.indices
      });
      yield;
      return;
    }
    if (e.kind !== 'owned-erase') {
      fail('event-handler-unresolved');
    }
    const erase = e.indices.filter(i => e.force || !e.retained.includes(i)),
    retained = e.indices.filter(i => !e.force && e.retained.includes(i));
    if (erase.length) {
      const beforeBoard=clone(this.s.board);
      const q = resolveBoardEvent(this.s.board, {
        kind: e.force?'force-erase': 'ordinary-erase', indices: erase
      }, this.context);
      requireLocal(q);
      this.s.board = q.board;
      this.syncOccurrences(beforeBoard,'owned-erase',e.role==='main'?this.matchedRemovalOwners.get(e.ownerId):null);
      this.logAll(q.trace);
    }
    for (const i of retained) {
      this.scheduleThaw([i], 1);
    }
    this.log({
      kind: 'erase-complete', indices: erase, retained, ownerId: e.ownerId
    });
    yield;
  }
  *gravity(callerPhase) {
    if(this.tapWindow)fail('ordinary-gravity-during-tap-pause');
    if(this.temporal&&(!Number.isSafeInteger(this.time)||this.nativeUnits!==this.time*25))fail('nonintegral-native-source-coordinate');
    const demand = gravityDemand(this.s, this.feeder, this.positions), sky = this.s.continuation.skyfall;
    if ((demand.moves.length || demand.feederEntries.length) && this.s.analysis.timeline.gravityModel !== 'legacy-native-16-v1') {
      fail('dynamic-gravity-model-required');
    }
    if (demand.entries.length && !this.feeder && !this.nativeCache && !(sky.kind === 'model' && sky.id === 'explicit-no-skyfall-v1' &&
      object(sky.parameters) && Object.keys(sky.parameters).length === 0))fail('dynamic-skyfall-model-required');
    if(this.nativeCache){
      const invocationId=`${this.actionId}/gravity/${++this.nativeInvocation}`;
      this.nativeGravity=beginNativeCacheGravity(this.s,this.positions,this.nativeCache,{invocationId,callerPhase,timestamp:this.time,increment:this.lastGravityTime===null?0:this.time-this.lastGravityTime,nextBumpTime:this.bumpTime,lastGravityTime:this.lastGravityTime,boardChanged:false});
      let logged=0;
      const accept=q=>{
        this.s=q.combatState;this.positions=q.positions;
        for(const row of q.trace.slice(logged)){
          if(row.kind==='native-fall')[this.tileIdentities[row.from],this.tileIdentities[row.to]]=[this.tileIdentities[row.to],this.tileIdentities[row.from]];
          if(row.kind==='native-cache-insert')this.tileIdentities[row.to]=row.requestId;
          this.log({...row,invocationId,callerPhase});
        }
        logged=q.trace.length;
        // options.lean (Claude 2026-10-30): callers that only read outcomes skip the per-invocation diagnostic snapshot,
        // which is used solely for the result's nativeGravity field.
        this.lastNativeGravity=this.options.lean?null:q.status==='complete'||q.status==='blocked'?{...snapshotNativeCacheGravity(this.nativeGravity,'final'),combatState:q.combatState}:q;
      };
      while(true){
        let q=resumeNativeCacheGravity(this.nativeGravity,{kind:'advance'});accept(q);
        if(q.status==='needs-draw'){
          const receipt=this.cacheDraw(q.requestId,invocationId);
          q=resumeNativeCacheGravity(this.nativeGravity,{kind:'draw',receipt});this.rng.committed++;accept(q);
        }
        if(q.status==='blocked')fail(q.blocked.code,'continuation.skyfall',JSON.stringify(q.blocked.details));
        if(q.status==='complete'){
          this.bumpTime=q.nextBumpTime;this.lastGravityTime=q.lastGravityTime;this.nativeGravity=null;
          this.log({kind:'native-cache-invocation-complete',invocationId,callerPhase,increment:q.clock.increment,fallingCount:q.fallingCount,boardChanged:q.boardChanged,minHeight:q.minHeight,nextBumpTime:q.nextBumpTime,lastGravityTime:q.lastGravityTime});break;
        }
        yield;
      }
    }else if (this.s.analysis.timeline.gravityModel === 'legacy-native-16-v1') {
      const q = advanceNativeGravity(this.s, this.positions, this.lastGravityTime === null?0: this.time-this.lastGravityTime, this.feeder);
      this.s = q.combatState;
      this.positions = q.positions;
      this.bumpTime = q.nextBumpDelay === null?null: this.time+q.nextBumpDelay;
      this.lastGravityTime = q.nextBumpDelay === null?null: this.time;
      this.logAll(q.trace);
      if (q.feeder) {
        this.feeder = q.feeder;
        this.s.continuation.skyfall.sequence = q.feeder.columns.flat().sort((a, b) => a.sourceOrdinal-b.sourceOrdinal).map(({
          sourceOrdinal, ...token
        }) => token);
      }
      if (q.blocked) {
        fail(q.blocked.code, 'continuation.skyfall', JSON.stringify(q.blocked.details));
      }
    }
    this.ordinaryDirty=false;
    this.log({
      kind: 'gravity-stable', movement: this.bumpTime !== null, skyfall: sky.id??sky.kind
    });
    yield;
  }
  readyCounterSteps() {
    if (!this.program) {
      return [];
    }
    const state = this.s.battle.disruptionState;
    return this.program.steps.filter(st => st.phase === state.phase && st.trigger.kind === 'counter-zero' &&
      !this.programDone.has(st.id) && state.counters.some(c => c.id === st.trigger.counterId && c.current.value === 0));
  }
  requireCounterCoverage() {
    if (!this.program) {
      return;
    }
    const state = this.s.battle.disruptionState;
    for (const counter of state.counters) {
      if (counter.current.value === 0 && !this.program.steps.some(st => st.phase === state.phase &&
        st.trigger.kind === 'counter-zero' && st.trigger.counterId === counter.id)) {
        fail('custom-counter-zero-transition-required');
      }
    }
  }
  *drainReadyCounters(beforeMain = false) {
    // Explicit hypothetical contract: select one ready step in declaration order,
    // commit atomically, then recompute eligibility. Executed IDs never re-enter.
    // The validated 128-step bound and a yield per commit prevent unbounded work.
    while (true) {
      const next = this.readyCounterSteps()[0];
      if (!next) {
        this.requireCounterCoverage();
        return;
      }
      yield* this.programStep(next.id, false, beforeMain);
    }
  }
  *initialCounters(beforeEvolved) {
    if (!this.program) {
      return;
    }
    const direct = !beforeEvolved && this.s.battle.mega?.evolved && this.s.combat.comboIndex === 1;
    for (const id of this.s.battle.disruptionState.counters.map(c => c.id)) {
      const counter = this.s.battle.disruptionState.counters.find(c => c.id === id);
      const before = counter.current.value;
      const suppression = this.s.combat.disruptionSuppression;
      const suppressed = suppression?.counterId === counter.id && suppression.remainingMoves>0;
      if (suppressed) {
        suppression.remainingMoves--;
      }
      if (!direct && !suppressed && this.s.battle.status.kind === 'none' && counter.current.value>0) {
        counter.current.value--;
      }
      this.log({
        kind: 'custom-counter-tick', counterId: counter.id, before, after: counter.current.value, stalled: direct
      });
      yield* this.drainReadyCounters();
      yield;
    }
  }
  *counterIntent(event) {
    if (!this.program) {
      fail('disruption-intent-phase-unresolved');
    }
    const counter = this.s.battle.disruptionState.counters.find(x => x.id === event.counterId);
    if (!counter || event.capturedPhase !== this.s.battle.disruptionState.phase || counter.kind !== event.counterKind ||
      counter.current.value !== event.before)fail('disruption-intent-stale');
    if (event.operation === 'reset-to-max') {
      if (event.after !== counter.max.value) {
        fail('disruption-intent-stale');
      }
      counter.current.value = event.after;
    } else if (event.operation === 'suppress-disruptions') {
      if (event.unit !== 'moves' || !int(event.amount, 1)) {
        fail('disruption-intent-unit-unresolved');
      }
      // Explicit custom suppression is distinct from paralysis/status constants.
      this.s.combat.disruptionSuppression = {
        counterId: counter.id, remainingMoves: event.amount
      };
    } else if (event.operation === 'trigger-program') {
      if (event.programId !== this.program.id || !equal(event.program, this.program)) {
        fail('disruption-program-stale');
      }
      const steps = this.program.steps.filter(st => st.phase === this.s.battle.disruptionState.phase &&
        st.trigger.kind === 'goad' && !this.programDone.has(st.id));
      if (!steps.length) {
        fail('custom-goad-transition-required');
      }
      for (const st of steps) {
        yield* this.programStep(st.id, true, true);
      }
    } else fail('disruption-intent-operation-unresolved');
    this.log({
      kind: 'custom-counter-intent', operation: event.operation, counterId: counter.id, before: event.before, after: this.s.battle.disruptionState.counters.find(c => c.id === event.counterId).current.value
    });
    yield;
    yield* this.drainReadyCounters(true);
  }
  *programStep(id, drain = true, beforeMain = false) {
    if (this.firstLethal) {
      fail('post-lethal-enemy-order-unresolved');
    }
    const st = this.program?.steps.find(x => x.id === id);
    if (!st || this.programDone.has(id)) {
      fail('custom-program-step-replayed');
    }
    if (st.phase !== this.s.battle.disruptionState.phase) {
      fail('custom-program-phase-stale');
    }
    if ((beforeMain || st.trigger.kind === 'goad') && st.operations.some(op =>
      op.kind !== 'uncloud' && op.indices.some(i => this.activationClaim.indices.includes(i)))) {
      fail('goad-active-main-target-unresolved');
    }
    // Validate and stage all primitives atomically before publishing any board edit.
    const staged = clone(this.s), events = [], trace = [];
    for (const op of st.operations) {
      const removed = staged.combat.claims.filter(c => c.indices.some(i => op.indices.includes(i)));
      if (op.kind !== 'uncloud') {
        staged.combat.claims = staged.combat.claims.filter(c => !removed.includes(c));
      }
      projectRegistries(staged);
      const q = resolveBoardEvent(staged.board, op, this.context);
      requireLocal(q);
      staged.board = q.board;
      trace.push(...q.trace);
      events.push(...q.pendingEvents);
    }
    for (const reset of st.resets) {
      staged.battle.disruptionState.counters.find(c => c.id === reset.counterId).current.value = reset.value;
    }
    staged.battle.disruptionState.phase = st.nextPhase;
    if (staged.combat.disruptionContext) {
      staged.combat.disruptionContext.phase = st.nextPhase;
    }
    const beforeProgramBoard=clone(this.s.board);
    this.s = staged;
    this.syncOccurrences(beforeProgramBoard,'disruption');
    this.programDone.add(id);
    this.log({
      kind: 'custom-disruption-step', stepId: id, model: CUSTOM_PROGRAM_MODEL, evaluation: this.program.evaluation, phase: st.phase, nextPhase: st.nextPhase
    });
    this.logAll(trace);
    for (const event of events) {
      if (event.kind === 'legacy-thaw-release')this.scheduleThaw(event.indices, event.delay);
    else fail('custom-program-pending-unresolved');
    }
    yield;
    if (drain) {
      yield* this.drainReadyCounters(beforeMain);
    }
  }
  resumeOrdinary(match) {
    const board = clone(this.s.board);
    board.forEach(c => {
      c.state.claimed = false;
      c.state.active = false;
    });
    if (match.indices.some(i => this.s.board[i].state.active || this.s.board[i].state.claimed) || !orderedMatches(board, null, {
      ...this.context, supports: supports(this.s), megaPokemonId: null
    }).some(m => equal(m.indices, match.indices) && equal(m.icon, match.icon)))fail('deferred-main-match-stale');
    const member = supports(this.s).find(m => m.pokemonId === match.icon.pokemonId);
    if (!member) {
      fail('member-required');
    }
    const type = this.s.team.mega && this.s.battle.mega.evolved && this.s.team.members[this.s.team.mega.slot].pokemonId === member.pokemonId?this.s.team.mega.type: member.type;
    const status = this.s.battle.status, definitions = {
      none: [1, null],
      burn: [1.5, 'Fire'],
      sleep: [1.2, 'all'],
      fear: [1.5, 'Ghost'],
      frozen: [1.2, 'Ice'],
      poison: [1.5, 'Poison'],
      paralyze: [1, null],
      delay: [1, null]
    };
    if (!definitions[status.kind] || status.kind !== 'none' && (status.duration?.state !== 'known' || !int(status.duration.value, 1))) {
      fail('status-state-required');
    }
    const [boost, recipient] = definitions[status.kind], ap = attackPower({
      basePower: member.reference.bp,
      level: member.level,
      levelCap: member.reference.levelCap,
      rmlCap: member.reference.rmlCap,
      rml: member.rml
    });
    const raw = basicDamage({
      ap,
      typeFactor: typeMultiplier(type, this.s.battle.opponentType.value),
      length: match.length,
      comboIndex: this.s.combat.comboIndex,
      statusFactor: recipient === 'all' || recipient === type?boost: 1,
      skillFactor: 1,
      comboFactor: comboDamageMultiplier(this.s, type, this.context),
      attackPowerUp: this.s.rules.items.includes('attack-power-up')
    });
    return {
      raw,
      hpReduction: this.s.battle.hpBar.value?Math.min(raw, this.s.battle.remainingHP.value): na(),
      ko: this.s.battle.hpBar.value?raw >= this.s.battle.remainingHP.value: na(),
      kind: 'resumed-realized-main'
    };
  }
  settleMoveClocks(phase) {
    if (this.s.rules.mode !== 'moves'&&!this.temporal) {
      fail('timed-clock-unresolved');
    }
    for(const event of this.obligations.filter(e => ['status-clock-required', 'mega-evolution-clock-required'].includes(e.kind)))this.log({
      kind: 'native-move-clock-settled', eventKind: event.kind, phase, source: 'SimulationTask262-275; action-initial status only'
    });
    this.obligations = this.obligations.filter(e => !['status-clock-required', 'mega-evolution-clock-required'].includes(e.kind));
  }
  pauseThawChain() {
    const pending = this.ledger.pending();
    if (!this.chainCombos || this.bumpTime !== null || this.matches.length || !pending.length || pending.some(r => r.payload.kind !== 'owned-thaw-release')) {
      return;
    }
    if (this.s.skillHistory.values.shapeCarry !== null) {
      if(!this.shapeReceipt)fail('shape-chain-pause-retirement-unresolved');
      this.log({kind:'shape-modifier-cleared-on-thaw-pause',receipt:clone(this.shapeReceipt),finishedActionsRetained:this.shapeFinished.length,source:'SimulationTask308-310'});
      this.s.skillHistory.values.shapeCarry=null;this.shapeReceipt.modifierPresent=false;
    }
    for (const modifier of this.s.skillHistory.values.comboModifiers)if (modifier.chainId !== this.s.combat.chainId ||
      modifier.lifetime !== 'chain-end')fail('combo-chain-stale');
    this.log({
      kind: 'native-chain-pause', comboCountBefore: this.chainCombos, source: 'SimulationTask307-310,340-354', actionComplete: false
    });
    this.cacheLifecycle('chain-break',{chainId:this.s.combat.chainId,reason:'explicit native thaw pause'});
    this.chainCombos = 0;
    this.s.skillHistory.values.comboModifiers = [];
    this.obligations = this.obligations.filter(e => e.kind !== 'combo-modifier-clear-required');
    this.s.combat.chainId = this.actionId+':chain:'+ ++this.chainNumber;
  }
  isRegisteredShape(match) {
    return this.context.shapeModel===REGISTERED_SHAPE_MODEL && !match.mega &&
      SKILL_CAPABILITIES.some(c=>c.ruleId===supports(this.s).find(m=>m.pokemonId===match.icon.pokemonId)?.activeSkill.id && c.platform===this.s.rules.platform && c.family==='two-line-next-match-carry');
  }
  validShapeRecipient(match,cap) {
    const receipt=this.shapeReceipt,carry=this.s.skillHistory.values.shapeCarry;
    cap??=SKILL_CAPABILITIES.find(c=>c.ruleId===supports(this.s).find(m=>m.pokemonId===match.icon.pokemonId)?.activeSkill.id&&c.platform===this.s.rules.platform);
    return !!receipt && receipt.modifierPresent && receipt.inputRevision===this.s.revision &&
      receipt.chainId===this.s.combat.chainId && receipt.sourceEventId!==this.s.combat.matchEventId &&
      equal(receipt.carry,carry) && this.s.combat.comboIndex===2 && !match.mega && match.icon.kind==='pokemon' &&
      ['ordinary','two-line-next-match-carry','hp-override','status-application','remaining-condition','successful-streak','count-additive','chain-type-modifier','board-effect'].includes(cap?.family) && this.shapeFinished.length===1;
  }
  finishShapeMain(q) {
    // executeFinishedActions snapshots and clears BEFORE callbacks: a newly
    // installed remover runs after the next actual completed main, not a partner ID.
    const previous=this.shapeFinished.splice(0);
    for(const action of previous){
      if(action.kind!=='remove-shape' || !this.shapeReceipt || action.sourceEventId!==this.shapeReceipt.sourceEventId)fail('shape-finished-action-stale');
      this.log({kind:'shape-finished-action',operation:'remove-weaker',sourceEventId:action.sourceEventId,
        recipientEventId:this.s.combat.matchEventId,modifierPresent:this.shapeReceipt.modifierPresent,source:'Effect6960-6974; SimulationTask155-168'});
      if(this.shapeReceipt.modifierPresent && this.s.skillHistory.values.shapeCarry!==null)fail('shape-consumption-not-committed');
      this.shapeReceipt=null;
    }
    if(this.isRegisteredShape(this.activationClaim.match)&&q.activation?.activated){
      if(this.shapeReceipt||this.shapeFinished.length)fail('shape-finished-action-stacking');
      this.shapeReceipt={sourceEventId:this.s.combat.matchEventId,chainId:this.s.combat.chainId,inputRevision:this.s.revision,
        model:REGISTERED_SHAPE_MODEL,modifierPresent:true,carry:clone(this.s.skillHistory.values.shapeCarry)};
      this.shapeFinished.push({kind:'remove-shape',sourceEventId:this.s.combat.matchEventId});
      this.log({kind:'shape-finished-action',operation:'install-weaker',receipt:clone(this.shapeReceipt),source:'Effect2808-2840; SimulationTask155-168'});
    }
  }
  retireSourceShape() {
    if(!this.shapeReceipt && !this.shapeFinished.length)return;
    // Called only after native work drains. The source task owns callbacks and
    // modifiers; they do not become history in the next SimulationTask/action.
    this.recordSourceSettlement();
    if(this.shapeFinished.length!==1||this.shapeFinished[0].sourceEventId!==this.shapeReceipt?.sourceEventId)fail('shape-finished-action-stale');
    this.log({kind:'shape-source-task-retired',receipt:clone(this.shapeReceipt),unexecutedActions:clone(this.shapeFinished),scope:'drained source task lifetime; no invented recipient score'});
    this.shapeFinished=[];this.shapeReceipt=null;this.s.skillHistory.values.shapeCarry=null;
  }
  *closeTerminal() {
    if(!this.continuationAdmitted||terminalSelection(this.s)!==TERMINAL_EVALUATION_MODEL.id||
      this.s.continuation.disruptions.kind!=='none'||this.s.battle.disruptionState.counters.length)fail('terminal-model-applicability-unresolved');
    this.recordSourceSettlement();
    this.retireSourceShape();
    if(this.s.skillHistory.values.pendingChance!==null||this.s.skillHistory.values.shapeCarry!==null||
      this.obligations.some(e=>e.kind!=='combo-modifier-clear-required'))fail('terminal-lifecycle-unresolved');
    for(const modifier of this.s.skillHistory.values.comboModifiers){
      if(modifier.chainId!==this.s.combat.chainId||modifier.lifetime!=='chain-end')fail('combo-chain-stale');
      comboDamageMultiplier(this.s,this.s.team.members.find(m=>object(m))?.type,this.context);
    }
    this.s.skillHistory.values.comboModifiers=[];this.obligations=[];
    this.cacheLifecycle('chain-break',{chainId:this.s.combat.chainId,reason:'supported terminal source task ended'});
    const kind=this.s.battle.remainingHP.value===0?'defeated':this.s.battle.remainingMoves.value===0?'stage-failed':null;
    if(!kind)fail('terminal-predicate-not-satisfied');
    this.log({kind:'qualified-terminal-evaluation',model:TERMINAL_EVALUATION_MODEL.id,outcome:kind,
      evaluationPhase:TERMINAL_EVALUATION_MODEL.evaluationPhase,remainingHP:clone(this.s.battle.remainingHP),remainingMoves:clone(this.s.battle.remainingMoves)});
    const result=this.result(null);delete result.reason;result.status='complete';result.issues=[];result.pendingRequirements=[];
    result.metrics.partial=false;result.metrics.rankingEligible=true;result.rng.populationEligible=true;
    result.metrics.populationModel=TERMINAL_EVALUATION_MODEL.id;result.metrics.populationConditions=this.populationConditions();
    result.terminal={kind,model:TERMINAL_EVALUATION_MODEL.id,evaluationTime:{value:this.time,unit:'legacy-solver-tick'},stageCleared:kind==='defeated',observed:false};
    result.provenance.kind='conditional-source-terminal-model';
    this.completed=result;yield;
  }
  populationConditions(){return {closure:this.s.analysis.timeline.decisionModel?.id??null,
    ...(this.temporal?{temporalPolicy:clone(this.temporal)}:{}),
    terminalEvaluation:this.versions.terminalEvaluation,registeredShapeModel:this.versions.registeredShapeModel,
    terminalEvidence:this.versions.terminalEvaluation===TERMINAL_EVALUATION_MODEL.id?clone(TERMINAL_EVALUATION_MODEL):null,
    registeredShapeEvidence:this.versions.registeredShapeModel?clone(REGISTERED_SHAPE_EVIDENCE):null,
    currentActionContinuation:this.versions.currentActionContinuation,physics:this.versions.physicsModel,
    skyfall:this.versions.skyfallModel,nativeCache:this.nativeCache?clone(this.s.continuation.skyfall):null,disruption:this.versions.disruptionModel,programId:this.program?.id??null,
    disruptionEvaluation:this.program?.evaluation??null,platform:this.s.rules.platform};}
  *close() {
    if (this.s.rules.mode==='moves' && this.s.battle.remainingMoves.value < 1 || this.s.battle.hpBar.value && this.s.battle.remainingHP.value < 1) {
      fail('post-cascade-battle-outcome-unresolved');
    }
    const model = this.s.analysis.timeline.decisionModel;
    validateCustomClosure(model);
    this.requireCounterCoverage();
    if (this.readyCounterSteps().length) {
      fail('custom-boundary-ready-counter-step');
    }
    const demand = gravityDemand(this.s, this.feeder, this.positions);
    if (demand.moves.length || demand.feederEntries.length) {
      fail('custom-boundary-pending-gravity');
    }
    if (this.ledger.pendingView().length || this.matches.length || this.bumpTime !== null || this.s.combat.claims.length ||
      this.s.combat.activeEffects.length || this.s.board.some(c => c.state.falling || c.state.phase &&
      c.state.phase !== 'normal'))fail('custom-boundary-pending-mechanics');
    const unresolved = this.obligations.filter(e => e.kind !== 'combo-modifier-clear-required');
    if (unresolved.length) {
      fail('custom-boundary-lifecycle-unresolved');
    }
    // Check in small directed batches; each candidate check is one bounded unit.
    let proof = null;
    for (let pickup = 0; pickup<36 && !proof; pickup++)for (let destination = 0; destination<36 && !proof; destination++) {
      if (pickup === destination) {
        continue;
      }
      const action = {
        kind: 'swap', pickup, destination, taps: [], waits: [], elapsedMs: 0
      }, check = legalSwap(this.s, action);
      this.log({
        kind: 'next-swap-check', pickup, destination, eligible: check.ok
      });
      if (check.ok) {
        proof = action;
      }
      yield;
    }
    if (!proof) {
      fail('deadboard-reshuffle-unresolved');
    }
    for (const modifier of this.s.skillHistory.values.comboModifiers) {
      if (modifier.chainId !== this.s.combat.chainId || modifier.lifetime !== 'chain-end') {
        fail('combo-chain-stale');
      }
      // Imported helper validates model, source factor, type and version prerequisites.
      comboDamageMultiplier(this.s, this.s.team.members.find(m => object(m))?.type, this.context);
    }
    this.s.skillHistory.values.comboModifiers = [];
    this.obligations = [];
    this.log({
      kind: 'next-swap-proved', action: proof
    });
    this.log({
      kind: 'custom-chain-ended', chainId: this.s.combat.chainId, model: model.id, historyPreserved: true
    });
    this.cacheLifecycle('chain-break',{chainId:this.s.combat.chainId,reason:'explicit selected custom chain end'});
    const result = this.result(null);
    delete result.reason;
    result.status = 'complete';
    result.issues = [];
    result.pendingRequirements = [];
    result.metrics.partial = false;
    result.metrics.rankingEligible = true;
    result.metrics.populationModel = model.id;
    result.metrics.populationConditions = this.populationConditions();
    if(terminalSelection(this.s)===TERMINAL_EVALUATION_MODEL.id)result.metrics.populationModel=TERMINAL_EVALUATION_MODEL.id;
    if(this.temporal)result.metrics.populationModel=this.temporal.terminal;
    result.versions.decisionModel = model.id;
    result.terminal = {
      kind: 'custom-next-decision', model: model.id, legalNextSwap: proof, observed: false
    };
    result.provenance.kind = this.temporal?'conditional-temporal-model':'conditional-custom-model';
    result.provenance.customClosure = clone(model);
    if (this.program) {
      result.provenance.customProgram = clone(this.program);
    }
    result.rng.populationEligible = true;
    this.completed = result;
  }
  result(reason, issue) {
    return {
      status: 'incomplete',
      reason,
      inputRevision: this.s.revision,
      versions: clone(this.versions),
      action: clone(this.a),
      ...(this.temporal?{temporal:{policy:clone(this.temporal),clocks:clockDiagnostics(this.wallUnits,this.nativeUnits,this.countdownUnits),timer0:this.timer0,tapOrdinal:this.tapOrdinal,window:clone(this.tapWindow)}}:{}),
      trace: clone(this.trace),
      metrics: clone(this.metrics),
      endingBoard: clone(this.s.board),
      ...(this.nativeCache?{
        nativeCache:snapshotNativeCache(this.nativeCache),
        nativeGravity:this.nativeGravity?snapshotNativeCacheGravity(this.nativeGravity):clone(this.lastNativeGravity),
        tileIdentities:clone(this.tileIdentities)
      }:{}),
      actionResolution: {
        rule: this.versions.currentActionContinuation,
        admitted: this.continuationAdmitted,
        initialHP: clone(this.initialHP),
        currentHP: clone(this.s.battle.remainingHP),
        firstLethal: clone(this.firstLethal),
        sourceSettlement: clone(this.sourceSettlement)
      },
      endingState: {
        battle: clone(this.s.battle),
        skillHistory: clone(this.s.skillHistory),
        continuation: clone(this.s.continuation),
        combat: clone(this.s.combat)
      }, terminal: {
        kind: 'unresolved', reason
      }, horizon: {
        kind: 'complete-action',
        windowMs: this.s.rules.mode === 'timed'?this.s.analysis.windowMs.value: null,
        elapsedSwapMs: this.a.elapsedMs,
        nativeTime: this.temporal?{
          value:this.nativeUnits/25,unit:'modeled-native-unit',exact:rational(this.nativeUnits,25),sourceCoordinate:this.time
        }:{
          value: this.time, unit: 'legacy-solver-tick'
        }
      }, issues: issue?[{
        code: reason, path: issue.path??'', message: issue.message
      }]: [], pendingRequirements: [...clone(this.obligations), ...this.shapeFinished.map(action=>({kind:'source-shape-finished-action',action:clone(action),receipt:clone(this.shapeReceipt)})), ...this.readyCounterSteps().map(st => ({
        kind: 'custom-counter-ready', stepId: st.id, phase: st.phase, evaluation: this.program.evaluation
      })), ...this.ledger.pending().map(x => ({
        kind: x.payload.kind, due: x.due, eventKey: x.key
      })), {
        kind: reason
      }], rng: clone(this.rng), provenance: {
        kind: 'conditional-source-model-prefix',
        terminalEvaluation: terminalSelection(this.s)===TERMINAL_EVALUATION_MODEL.id ? clone(TERMINAL_EVALUATION_MODEL) : null,
        registeredShapeModel: this.versions.registeredShapeModel,
        registeredShapeEvidence: this.versions.registeredShapeModel?clone(REGISTERED_SHAPE_EVIDENCE):null,
        currentActionContinuation: this.temporal?clone(this.temporal):this.versions.currentActionContinuation ? clone(CURRENT_ACTION_CONTINUATION_RULE) : null,
        physicalSettlement:clone(PHYSICAL_SETTLEMENT_RULE),
        nativeCache:nativeCacheEvidence(this.s.continuation.skyfall),
        ...(this.program ? { customProgram: clone(this.program) } : {}),
        observedGameParity: false,
        observedGameTraces: 0,
        selectedConditions: clone(this.s.analysis.timeline),
        phaseInventory: clone(phaseInventory)
      }
    };
  }
}
export function createActionStepper(scenario, action, options = {}) {
  let validation = validateAnalysis(scenario, action);
  if (validation.ok) {
    const legality = legalSwap(scenario, action);
    const illegal = new Set(['same-icon', 'no-endpoint-match', 'frozen-pickup', 'frozen-destination']);
    if (!legality.ok && legality.supported && legality.issues.every(issue => illegal.has(issue.code))) {
      validation = { ok: false, scope: 'analysis', issues: clone(legality.issues) };
    }
  }
  if (!validation.ok)return {
    advance: () => ({
      done: true, result: clone(validation)
    }), snapshot: () => ({
      validation: clone(validation)
    })
  };
  const rt = new Runtime(scenario, action, options),
  iterator = pipeline(rt),
  now = typeof options.now === 'function'?options.now: () => performance.now();
  let result = null;
  const limits = options.limits??{}, maxSteps = limits.maxSteps??10000;
  if (!object(limits) || !int(maxSteps) || limits.deadline !== undefined && (!Number.isFinite(limits.deadline) ||
    limits.deadline<0))throw new RangeError('Computation limits require a nonnegative integer maxSteps and finite nonnegative absolute deadline.');
  const snapshot = () => ({
    board: clone(rt.s.board),
    trace: clone(rt.trace),
    steps: rt.steps,
    time: rt.time,
    ...(rt.temporal?{temporal:{clocks:clockDiagnostics(rt.wallUnits,rt.nativeUnits,rt.countdownUnits),window:clone(rt.tapWindow),tapOrdinal:rt.tapOrdinal,timer0:rt.timer0}}:{}),
    pending: rt.ledger.snapshot(),
    rng: clone(rt.rng),
    ...(rt.nativeCache?{
      nativeCache:snapshotNativeCache(rt.nativeCache),
      nativeGravity:rt.nativeGravity?snapshotNativeCacheGravity(rt.nativeGravity):clone(rt.lastNativeGravity),
      tileIdentities:clone(rt.tileIdentities)
    }:{})
  });
  const advance = ({
    maxSteps: budget = 1, maxWorkMs = 25, detach = true
  }  = {}) => {
    if (!int(budget, 1) || !Number.isFinite(maxWorkMs) || maxWorkMs <= 0) {
      throw new RangeError('Bounded advance requires positive maxSteps/maxWorkMs.');
    }
    const started = now();
    let count = 0;
    while (!result && count<budget) {
      let stop = null;
      if (options.shouldCancel?.()) {
        stop = 'canceled';
      }
      else if (rt.steps >= maxSteps)stop = 'safety-limit';
      else if (limits.deadline !== undefined && now() >= limits.deadline)stop = 'cpu-deadline';
      if (stop) {
        result = rt.result(stop);
        break;
      }
      try{
        const next = iterator.next();
        rt.steps++;
        count++;
        if (next.done) {
          result = rt.completed??rt.result('decision-boundary-unresolved');
        }
      }
      catch (error) {
        if (!error.code) {
          throw error;
        }
        result = rt.result(error.code, error);
      }
      if (now()-started >= maxWorkMs) {
        break;
      }
    }
    const progress = {
      steps: rt.steps, advanced: count, nativeTime: rt.time, phase: rt.trace.at(-1)?.kind??'validation', done: !!result
    };
    options.onProgress?.(clone(progress));
    return {
      done: !!result, ...(result?{
        result: detach?clone(result):result
      }
      : {}), progress
    };
  };
  return { advance, snapshot };
}
export function simulateAction(scenario, action, options = {}) {
  const stepper = createActionStepper(scenario, action, options);
  let state;
  do{
    // Claude 2026-10-30: the stepper is private to this call, so its final result is returned without a copy.
    state = stepper.advance({
      maxSteps: 64, maxWorkMs: 25, detach: false
    });
  }
  while (!state.done);
  return state.result;
}

// Shuffle Calc — player adapter (Claude, 29 Oct 2026).
// Builds a complete engine scenario from what a player can see (team, board, opponent type),
// declares every default it assumes, and ranks legal swaps by simulated outcomes.
import {snapshotEntry} from './snapshot.mjs';
import {legalSwap,CACHE_PRIOR_MODEL} from './board.mjs';
import {simulateAction} from './engine.mjs';
import {createRng} from './rng.mjs';
import {RULES_VERSION,DATA_VERSION} from './rules/platforms.mjs';
import {MEGA_MODEL_VERSION,megaThreshold} from './megas.mjs';

export const PLAYER_ADAPTER_VERSION='shuffle-calc-player-defaults-2026-10-29-v1';
export const PLAYER_ASSUMPTIONS=Object.freeze([
  'hp-uncapped',            // remaining HP treated as unlimited: damage is never cut by a KO
  'no-status',              // opponent has no status condition
  'no-disruptions',         // no disruption timers act during the move
  'fresh-skill-history',    // no previous skill streak or carried combo modifiers
  'unknown-skyfall-cache',  // falling icons start from the model prior, not a known queue
  'stable-board'            // the board is settled and ready for input
]);
const known=value=>({state:'known',value});
// Engine models that need an explicit opt-in. The player Calc adopts the engine's documented
// attributed models so these skills and Megas can be simulated; each is listed as an assumption.
export const MODEL_OPT_INS=Object.freeze({
  megaConflictModel:'catalog-types-legacy-effects-v1',     // Mega Altaria cap, Shiny Charizard types
  shapeModel:'agm-static-two-line-v1',                     // L/T/Cross shape skills
  radiusModel:'legacy-mincol-expansion-v1',                 // radius Megas (Blastoise, Audino)
  geometryDistributionModel:'legacy-independent-integer-draws-v1',
  positionDistributionModel:'conditional-uniform-without-replacement-v1',
  speciesDistributionModel:'conditional-uniform-canonical-species-v1',
  selectorModel:'legacy-air-selector-v1',                   // zigzag Megas (Manectric, Gallade)
  parserModel:'explicit-latias-latios-enum-v1',
  comboVariantModel:'attributed-initial-sl-later-base-v1',  // Brute Force, Relentless
  selectionModel:'uniform-without-replacement-v1',          // random picks (Transform, board effects)
  playerSkillModel:'player-skill-models-v1',                // Risk-Taker, Swat, Prank, Cheer, Super Cheer, Cloud Shot, Blindside
  simultaneousOrderModel:'registration-sequence-v1',        // effects due at the same moment resolve in scheduling order
  match6RatePolicy:'legacy-clamp-to-five-v1',               // a match of 6 uses the match-of-5 activation rate
  megaTargetMotionModel:'skip-falling-v1'                   // Mega effects skip icons that are still falling
});
const TIMELINE={model:'legacy-native-v1',gravityModel:'legacy-native-16-v1',
  decisionModel:{id:'hypothetical-stable-decision-v1',provenance:{kind:'custom',description:'Player adapter default: settled board before the analysed swap.'},
    assumptions:['normal stable board and no pending operations permit input','at least one supported legal next swap is required','same-chain combo modifiers retire at this boundary','cross-action skill history is preserved']},
  claims:[],activeEffects:[],temporalProfile:'hypothetical-live-tap-window-v1',cadenceProfile:'modeled-native-unit-cadence-v1'};

/** cell: pokemonId string | 'rock' | 'block' | 'coin' | 'empty' | {id, frozen} */
function boardCell(cell){
  const value=typeof cell==='object'&&cell?cell:{id:cell};
  const id=value.id,frozen=!!value.frozen;
  const icon=['rock','block','coin','empty'].includes(id)?{kind:id}:{kind:'pokemon',pokemonId:id};
  // Metal blocks carry their countdown (1-5 actions until they break).
  return {icon,frozen,cloud:false,state:id==='block'?{legacyMetal:value.metal??5}:{}};
}

/**
 * input = {referenceView, personalView, members:[id|null x4], mega?:{slot,name,evolved?,gauge?},
 *   board:[36 cells], platform?:'Mobile'|'3DS', opponentType?:string, supportCount?:3|4, extraSupport?:id, id?, now?}
 */
export const STATUS_KINDS=Object.freeze(['burn','sleep','fear','frozen','poison','paralyze']);
const hpLimited=s=>s.battle.remainingHP.value<1e9;
// Goals the player can rank swaps by (idea from Shuffle Move's grading modes; Claude, 14 Dec 2026).
// Each trial reports the metric; ranking uses the mean, then win chance (when HP is known) and damage.
export const GOALS=Object.freeze(['damage','combos','mega','disruptions','coins']);
const goalMean={damage:s=>s.sum/s.n,combos:s=>s.combos/s.n,mega:s=>(s.mega||0)/s.n,disruptions:s=>(s.dis||0)/s.n,coins:s=>(s.coins||0)/s.n};
// Rocks, blocks, frozen icons and clouds on the board; coins counted apart. Falling icons are never disruptions,
// so the drop from the start board to the ending board is what the move cleared.
const tally=board=>{let dis=0,coins=0;for(const c of board){const k=c.icon?.kind;if(k==='rock'||k==='block')dis++;else if(k==='coin')coins++;if(c.frozen)dis++;if(c.cloud)dis++;}return {dis,coins};};
// The same goal read from a ranking row (means already taken); the page uses the same mapping.
export const rowGoal=(r,goal)=>({damage:r.mean,combos:r.combos,mega:r.megaGain,disruptions:r.disruptions,coins:r.coins})[goal]??r.mean;
export function buildScenario(input){
  const members=Array.from({length:4},(_,i)=>input.members?.[i]??'__empty__');
  const supportCount=input.supportCount??4;
  const entry={id:input.id??'player-scenario',now:input.now??new Date(0).toISOString(),name:'',caller:{kind:'custom'},
    platform:input.platform??'Mobile',mode:'moves',
    team:{members,supportCount:known(supportCount),...(input.mega?{mega:{slot:input.mega.slot,name:input.mega.name}}:{}),
      fifthSupport:input.extraSupport?{state:'known',value:input.extraSupport}:{state:'not-applicable'}}};
  const s=snapshotEntry(entry,input.referenceView,input.personalView??{pokemon:[]});
  s.board=input.board.map(boardCell);
  const supports=[...s.team.members.slice(0,supportCount).filter(m=>m&&m!=='__empty__'),...(s.team.fifthSupport.state==='known'?[s.team.fifthSupport.value]:[])];
  // Battle state the player can set (Claude, 14 Dec 2026): opponent status with its remaining turns and the
  // opponent's remaining HP. Without HP, damage is not capped and no win is counted.
  const st=input.status,hp=input.remainingHP;
  s.battle={opponentType:known(input.opponentType??'Normal'),hpBar:known(true),remainingHP:known(Number.isSafeInteger(hp)&&hp>0?hp:1e9),remainingMoves:known(99),remainingTimeMs:{state:'not-applicable'},
    status:STATUS_KINDS.includes(st?.kind)&&Number.isSafeInteger(st.turns)&&st.turns>0?{kind:st.kind,duration:known(st.turns)}:{kind:'none',duration:{state:'not-applicable'}},disruptionState:{state:'known',counters:[],phase:0},
    mega:s.team.mega?{state:'known',stone:known(true),gauge:known(input.mega?.gauge??0),evolved:!!input.mega?.evolved}:{state:'not-applicable'}};
  s.continuation={skyfall:{kind:'model',id:'native-agm-entry-projection-v1',parameters:{cache:null,
      candidates:supports.map(m=>({kind:'pokemon',pokemonId:m.pokemonId})),
      cooldown:{active:false,megaPokemonId:s.team.mega?s.team.members[s.team.mega.slot].pokemonId:null,processed:0,history:'Player adapter default: no recent Mega activation.'},
      lifecycle:'agm-cache-lifecycle-erased-match-v1',initialization:CACHE_PRIOR_MODEL,edgePolicy:'open',distribution:'uniform-conditional-model',entropy:'seeded'}},
    disruptions:{kind:'none'}};
  s.skillHistory={state:'known',values:{lastSkillId:null,successfulStreak:0,pendingChance:null,comboModifiers:[],shapeCarry:null}};
  s.analysis={horizon:'complete-action',windowMs:{state:'not-applicable'},candidates:[],resultsState:'none',allowEmptyStartingCells:true,
    timeline:{...structuredClone(TIMELINE),context:{platform:s.rules.platform,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,
      skillModel:'shuffle-calc-skill-source-model-2026-10-15-v1',damageModel:'legacy-damage-order-v1',megaModel:MEGA_MODEL_VERSION,layerModel:'legacy-cell-cloud-v1',
      eventModel:'legacy-board-events-v1',matchOrder:'agm-descriptive-v1',countModel:'legacy-count-projection-v1',statusApplicationModel:'legacy-application-constants-v1',
      ...MODEL_OPT_INS}}};
  s.provenance.assumptions=[...PLAYER_ASSUMPTIONS];
  // An evolved Mega has a full gauge: the engine requires evolved === (stone && gauge >= threshold).
  if(s.battle.mega.state==='known'){
    s.battle.mega.gauge=known(0);s.battle.mega.evolved=false;
    let threshold=null;try{threshold=megaThreshold(s,s.analysis.timeline.context);}catch{}
    if(threshold!==null){const g=Math.max(0,Math.min(threshold,input.mega?.gauge??0)),evolved=!!input.mega?.evolved||g>=threshold;
      s.battle.mega.gauge=known(evolved?threshold:g);s.battle.mega.evolved=evolved;}
  }
  return s;
}

export function legalSwaps(scenario){
  const out=[],issues={};
  for(let p=0;p<36;p++)for(let d=0;d<36;d++){
    if(p===d)continue;
    const r=legalSwap(scenario,{kind:'swap',pickup:p,destination:d,elapsedMs:0,taps:[]});
    if(r.ok)out.push({pickup:p,destination:d});
    else for(const i of r.issues)issues[i.code]=(issues[i.code]||0)+1;
  }
  return {swaps:out,issues};
}

const seedHex=n=>(0x5eed0000+n).toString(16).padStart(16,'0');
// Long Mega cascades (20+ combos) need more than the engine's default 10,000 steps; the
// limit still stops a runaway trial (Claude, 14 Dec 2026).
const TRIAL_MAX_STEPS=100000;
const HP_SHARE_FLOOR=5e6;
export function runTrial(scenario,swap,trial){
  const r=simulateAction(scenario,{kind:'swap',pickup:swap.pickup,destination:swap.destination,taps:[],waits:[],elapsedMs:0},
    {lean:true,limits:{maxSteps:TRIAL_MAX_STEPS},rng:createRng({initState:seedHex(trial),initSequence:'0000000000000036'})});
  if(r.status!=='complete'){
    // For an unsupported skill the engine message starts with the skill name ("Prank: ...").
    const message=String(r.issues?.[0]?.message??''),reason=r.reason??r.issues?.[0]?.code??r.status;
    return {ok:false,reason,subject:reason==='skill-transition-unresolved'&&message.includes(':')?message.split(':')[0].trim():null};
  }
  // Skills that deal a share of the opponent's remaining HP (Vitality Drain, Absorb, ...) would hit the 1e9
  // placeholder when no HP was given; such a trial is left out and the page asks for the HP (Claude, 14 Dec 2026).
  if(!hpLimited(scenario)&&r.metrics.rawDamage>=HP_SHARE_FLOOR){
    const full=simulateAction(scenario,{kind:'swap',pickup:swap.pickup,destination:swap.destination,taps:[],waits:[],elapsedMs:0},
      {lean:false,limits:{maxSteps:TRIAL_MAX_STEPS},rng:createRng({initState:seedHex(trial),initSequence:'0000000000000036'})});
    const hit=(full.trace||[]).find(e=>e.kind==='damage'&&e.raw>=HP_SHARE_FLOOR);
    return {ok:false,reason:'hp-required',subject:hit?.ruleId??null};
  }
  const a=tally(scenario.board),b=tally(r.endingBoard),m0=scenario.battle.mega,m1=r.endingState?.battle?.mega;
  const mega=m0?.state==='known'&&!m0.evolved&&m1?.gauge?.state==='known'?Math.max(0,m1.gauge.value-m0.gauge.value):0;
  return {ok:true,damage:r.metrics.rawDamage,combos:r.metrics.combos,win:!!r.metrics.lethalDamage,mega,disruptions:Math.max(0,a.dis-b.dis),coins:Math.max(0,a.coins-b.coins),board:r.endingBoard,
    // Tiles whose identity is not an initial tile fell in during the move (random refills; Claude, 14 Dec 2026).
    fresh:Array.isArray(r.tileIdentities)?r.tileIdentities.map(t=>t!==null&&!String(t).includes('/initial-tile/')):null};
}

/**
 * Ranks legal swaps. Phase 1: one trial each. Phase 2: extra trials for the leaders until
 * maxTrials or budgetMs. Cooperative: awaits `pause()` between work slices so cancel can land.
 */
export async function searchBestSwaps(scenario,{budgetMs=8000,maxTrials=30,leaders=8,sliceMs=40,progressMs=250,resume=null,partition=null,goal='damage',onProgress=()=>{},shouldStop=()=>false,pause=()=>new Promise(r=>setTimeout(r,0)),now=()=>performance.now()}={}){
  const started=now(),{swaps:allSwaps,issues}=legalSwaps(scenario);
  // partition={index,count}: parallel workers each own every count-th legal swap.
  const swaps=partition?allSwaps.filter((_,i)=>i%partition.count===partition.index):allSwaps;
  // resume: raw stats from an earlier run of the same scenario; new trials continue the seed sequence.
  const prior=new Map((resume||[]).map(r=>[r.pickup+'-'+r.destination,r]));
  const stats=swaps.map(s=>({...s,n:0,sum:0,sq:0,min:Infinity,max:-Infinity,combos:0,wins:0,mega:0,dis:0,coins:0,failed:0,reason:null,subject:null,example:null,...(prior.get(s.pickup+'-'+s.destination)||{})}));
  for(const s of stats){if(s.min===null)s.min=Infinity;if(s.max===null)s.max=-Infinity;}
  // With the opponent's HP known, the chance to win this move ranks first, then average damage.
  const winsFirst=hpLimited(scenario),metric=goalMean[goal]??goalMean.damage,
    order=(a,b)=>(goal!=='damage'?metric(b)-metric(a):0)||(winsFirst?b.wins/b.n-a.wins/a.n:0)||b.sum/b.n-a.sum/a.n;
  let slice=now(),reported=now(),trials=0,stopped=null;
  const view=(phase)=>({phase,elapsedMs:Math.round(now()-started),legal:swaps.length,legalTotal:allSwaps.length,trials:stats.reduce((a,s)=>a+s.n+s.failed,0),issues,
    // The page ranks from raw counts; a running report skips the sorted copy.
    // A swap with any failed simulation is left out: its successful runs alone would be a biased sample.
    ranking:phase==='running'?[]:stats.filter(s=>s.n&&!s.failed).map(s=>({pickup:s.pickup,destination:s.destination,trials:s.n,mean:s.sum/s.n,
      sd:s.n>1?Math.sqrt(Math.max(0,(s.sq-s.sum*s.sum/s.n)/(s.n-1))):null,min:s.min,max:s.max,combos:s.combos/s.n,winRate:winsFirst?s.wins/s.n:null,megaGain:s.mega/s.n,disruptions:s.dis/s.n,coins:s.coins/s.n,failed:s.failed,example:s.example}))
      .sort((a,b)=>(goal!=='damage'?rowGoal(b,goal)-rowGoal(a,goal):0)||(winsFirst?b.winRate-a.winRate:0)||b.mean-a.mean||b.combos-a.combos||a.pickup-b.pickup||a.destination-b.destination),winsFirst,goal,
    unsupported:stats.filter(s=>!s.n&&s.failed).map(s=>({pickup:s.pickup,destination:s.destination,reason:s.reason})),
    raw:stats.map(s=>({pickup:s.pickup,destination:s.destination,n:s.n,sum:s.sum,sq:s.sq,min:s.n?s.min:null,max:s.n?s.max:null,combos:s.combos,wins:s.wins,mega:s.mega,dis:s.dis,coins:s.coins,failed:s.failed,reason:s.reason,subject:s.subject,...(phase==='running'?{}:{example:s.example})}))});
  const one=async(s)=>{
    const r=runTrial(scenario,s,s.n+s.failed);trials++;
    if(r.ok){s.n++;s.sum+=r.damage;s.sq+=r.damage*r.damage;s.min=Math.min(s.min,r.damage);s.max=Math.max(s.max,r.damage);s.combos+=r.combos;if(r.win)s.wins++;s.mega+=r.mega;s.dis+=r.disruptions;s.coins+=r.coins;if(!s.example)s.example=r.board.map((c,i)=>({v:c.icon.pokemonId??c.icon.kind,n:r.fresh?.[i]?1:0,f:c.frozen?1:0,m:c.icon.kind==='block'?c.state?.legacyMetal??null:null}));}
    else{s.failed++;s.reason=r.reason;s.subject=r.subject??s.subject;}
    // Yield often so a cancel message can land; report progress less often (each report is copied to the page).
    if(now()-slice>=sliceMs){if(now()-reported>=progressMs){onProgress(view('running'));reported=now();}await pause();slice=now();}
    if(shouldStop())stopped='cancelled';else if(now()-started>=budgetMs)stopped='budget';
  };
  for(const s of stats){if(stopped)break;if(!s.n&&!s.failed)await one(s);}
  while(!stopped){
    const open=stats.filter(s=>s.n&&s.n<maxTrials&&!s.failed).sort(order).slice(0,leaders);
    if(!open.length)break;
    const next=open.reduce((a,b)=>b.n<a.n?b:a);
    await one(next);
  }
  const result=view(stopped==='cancelled'?'cancelled':'done');result.stopReason=stopped??'complete';onProgress(result);return result;
}

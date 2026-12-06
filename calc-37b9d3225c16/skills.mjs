import {fastClone} from './fastclone.mjs';
/** Pure source-selected skill transitions; not observed current-game parity.
 * combatState is the reviewed Scenario plus transient combat:{comboIndex:integer>=1,
 * phase:'match-resolution', conditionPhase?:'after-action-consumption'|'swap-complete',
 * movesBeforeConsumption?:TaggedInteger}. battle.remainingMoves/TimeMs are current
 * at this event, not an editor snapshot. AP uses canonical Member.reference.bp.
 * skillHistory.values consumes explicit {lastSkillId:null|string,successfulStreak:int>=0,
 * pendingChance:null|{sourceSkill:'Cheer'|'Super Cheer',percentagePoints:5|100,
 * consume:'next-match',recipientEventId,model,rulesVersion,dataVersion,modelVersion},
 * comboModifiers:[]}. Empty modifier list is explicit none;
 * nonempty/unresolved modifiers block until their source lifetime is implemented.
 * Additional known history field: shapeCarry:null|{sourceSkillId,factor,targetComboIndex:2,
 * chainId,modelVersion,rulesVersion,dataVersion}; missing never implies none.
 * combat.chainId binds combo/carry ownership; countPhase:'before-main-score' and
 * context.countModel:'legacy-count-projection-v1' bind additive count snapshots.
 * combat.matchEventId binds pendingChance.recipientEventId; chanceContext supplies
 * the declared future recipient ID plus named additive-point/guarantee interpretation.
 * Hard-ineligible/no-skill/later-combo/stacking retirement remains incomplete.
 * combat.disruptionContext:{model:'attributed-visible-move-counter-v1',counterId,
 * phase,programId?} corresponds to canonical battle.disruptionState known entries
 * {id,kind:'moves'|'combos'|'time-ms',visible,current:TaggedInt,max:TaggedInt}.
 * This module supports captured visible move-counter intents only; unsupported
 * kinds/multiple relevant counters/mismatched phases never get default selection.
 * Goad requires identified program payload; Task6 executes it before scoring.
 * Legacy conflicting status application constants require explicit context model;
 * no same-action decrement is performed here. Source-known size6 lookup requires
 * match6RatePolicy:'legacy-clamp-to-five-v1'; true family size gates remain separate.
 * No alternate persisted Scenario schema, implicit numeric defaults, storage or clocks.
 * complete means this conditional match skill transition only. Main erasure, deferred
 * skill board events/status clock and later cascades remain pending engine/timeline work.
 */
import {validateRegistries, validateSourceActivationBinding, equal, TIMELINE_MODEL_VERSION} from './timeline.mjs';
import {RULES_VERSION,DATA_VERSION,getRule,listRules} from './rules/platforms.mjs';
import {assertBoard,assertKnownState,phaseOf,iconKey,recognizeMatches} from './matches.mjs';
export const SKILL_MODEL_VERSION='shuffle-calc-skill-source-model-2026-10-15-v1';
export const REGISTERED_SHAPE_MODEL='legacy-registered-shape-v1';
export const REGISTERED_SHAPE_EVIDENCE=Object.freeze({
 id:'registered-shape-source-bindings-2026-10-15-v1',model:REGISTERED_SHAPE_MODEL,
 eligibilitySource:'Effect.java2726-2804,2851-2965,2976-3138',
 eligibilitySha256:'9a0490a6ac09955c63105b4b6e109931a12d6f8e4e563ee931a79a1a14b7c37f',
 lifecycleSource:'SimulationTask100-130,155-168,290-325,340-354,378-384,1129-1154',
 lifecycleSha256:'39fb4ea130eb2e52f744cbc972dd531b08e54117d441854554d887f0a4098154',
 geometryChoice:'Current claimed lines; selected descriptive L/T endpoints; L limits/otherLimits bug not ported; source Cross Mobile/3DS split',
 lifetime:'Source task-local finished callbacks; current-SL origin then SL1 next supported nonpersistent main; thaw clears multiplier only',
 observedGameTraces:0
});
export const DAMAGE_MODEL_VERSION='legacy-damage-order-v1';
const AP_CURVES={"30":[30,35,39,42,45,47,49,51,53,55,61,67,73,79,85,88,91,94,97,100,102,104,106,108,110,112,114,116,118,120],"40":[40,43,46,48,50,52,54,56,58,60,66,72,78,84,90,93,96,99,102,105,107,109,111,113,115,117,119,121,123,125],"50":[50,53,56,58,60,62,64,66,68,70,75,80,85,90,100,103,106,109,112,115,116,117,118,119,120,122,124,126,128,130],"60":[60,63,66,68,70,72,74,76,78,80,84,88,92,96,105,108,111,114,117,120,121,122,123,124,125,127,129,131,133,135],"70":[70,73,76,78,80,82,84,86,88,90,93,96,99,102,110,113,116,119,122,125,126,127,128,129,130,132,134,136,138,140],"80":[80,83,86,88,90,92,94,96,98,100,102,104,106,108,115,118,121,124,127,130,131,132,133,134,135,137,139,141,143,145],"90":[90,93,96,98,100,102,104,106,108,110,112,114,116,118,120,123,126,129,132,135,136,137,138,139,140,142,144,146,148,150]};
// PkmType.java:23-49: target rows; attacking columns; source integers /2.
const TYPE_ROWS={"Normal":[2,2,2,2,2,2,4,2,2,2,2,2,2,1,2,2,2,2],"Fire":[2,1,4,1,2,1,2,2,4,2,2,1,4,2,2,2,1,1],"Water":[2,1,1,4,4,1,2,2,2,2,2,2,2,2,2,2,1,2],"Grass":[2,4,1,1,1,4,2,4,1,4,2,4,2,2,2,2,2,2],"Electric":[2,2,2,2,1,2,2,2,4,1,2,2,2,2,2,2,1,2],"Ice":[2,4,2,2,2,1,4,2,2,2,2,2,4,2,2,2,4,2],"Fighting":[2,2,2,2,2,2,2,2,2,4,4,1,1,2,2,1,2,4],"Poison":[2,2,2,1,2,2,1,1,4,2,4,1,2,2,2,2,2,1],"Ground":[2,2,4,4,1,4,2,1,2,2,2,2,1,2,2,2,2,2],"Flying":[2,2,2,1,4,4,1,2,1,2,2,1,4,2,2,2,2,2],"Psychic":[2,2,2,2,2,2,1,2,2,2,1,4,2,4,2,4,2,2],"Bug":[2,4,2,1,2,2,1,2,1,4,2,2,4,2,2,2,2,2],"Rock":[1,1,4,4,2,2,4,1,4,1,2,2,2,2,2,2,4,2],"Ghost":[1,2,2,2,2,2,1,1,2,2,2,1,2,4,2,4,2,2],"Dragon":[2,1,1,1,1,4,2,2,2,2,2,2,2,2,4,2,2,4],"Dark":[2,2,2,2,2,2,4,2,2,2,1,4,2,1,2,1,2,4],"Steel":[1,4,2,1,2,1,4,1,4,1,1,1,1,2,1,2,1,1],"Fairy":[2,2,2,2,2,2,1,4,2,2,2,1,2,2,1,1,4,2]};
const TYPES=Object.keys(TYPE_ROWS);
const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>fastClone(v);
const hasUnknown=v=>object(v)&&(v.state==='unknown'||Object.values(v).some(hasUnknown))||Array.isArray(v)&&v.some(hasUnknown);
const known=value=>({state:'known',value});
const na=()=>({state:'not-applicable'});
function fail(code,path=code,message=code){throw Object.assign(new RangeError(message),{code,path});}
function tagged(v,path,predicate=number){if(v?.state!=='known'||!predicate(v.value))fail('known-value-required',path);return v.value;}
function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
/** Sobble AP seven curves through level30; source agreement != current-game validation.
 * Every bound/applied RML must be explicit, independently referenced and valid. */
export function attackPower({basePower,level,levelCap,rmlCap,rml}={}){
 if(!Object.hasOwn(AP_CURVES,basePower)||!integer(basePower))fail('base-power-required','reference.bp');
 if(!integer(levelCap,1,30)||!integer(rmlCap,0,levelCap-1)||!integer(rml,0,rmlCap)||!integer(level,1,levelCap)||level>levelCap-rmlCap+rml)fail('level-rml-unresolved','level');
 return AP_CURVES[basePower][level-1];
}
/** Exact canonical title-cased Pokemon type names; no neutral fallback/obstacle AP. */
export function typeMultiplier(attacker,target){
 if(!Object.hasOwn(TYPE_ROWS,target)||!TYPES.includes(attacker))fail('type-required','type');
 return TYPE_ROWS[target][TYPES.indexOf(attacker)]/2;
}
/** One realized legacy branch; no expected NumberSpan/HP clamp. comboIndex is1-based.
 * Binary64 operation order follows T1028,1030 then floor and AP Up T1044-1047.
 * All status/skill/combo factors are explicit; caller must resolve their provenance. */
export function basicDamage({ap,typeFactor,length,comboIndex,statusFactor,skillFactor,comboFactor,attackPowerUp}={}){
 if(!integer(ap)||![0.5,1,2].includes(typeFactor)||!integer(length,3,6)||!integer(comboIndex,1)||![statusFactor,skillFactor,comboFactor].every(number)||typeof attackPowerUp!=='boolean')fail('damage-input-unresolved','damage');
 const thresholds=[1,2,5,10,25,50,75,100,200],factors=[1,1.1,1.15,1.2,1.3,1.4,1.5,2,2.5];
 let chain=1;for(let i=0;i<thresholds.length;i++)if(comboIndex>=thresholds[i])chain=factors[i];
 const preEffect=ap*typeFactor*chain*({3:1,4:1.5,5:2,6:3}[length]);
 const result=Math.floor((skillFactor*comboFactor*statusFactor)*preEffect)*(attackPowerUp?2:1);
 if(!integer(result))fail('damage-overflow','damage');return result;
}
const sourceEvidence=freeze([
 {kind:'legacy-source-assertion',source:'SimulationTask.java',sha256:'39fb4ea130eb2e52f744cbc972dd531b08e54117d441854554d887f0a4098154',lines:'1019-1119;132-144',observed:false},
 {kind:'attributed-source-assertion',source:'advanced-game-mechanics.md',sha256:'825803efc1384ada6d6ef33d2376c2c321b5dbf247064e1e8c2cbcc77000ae52',lines:'68-84',observed:false},
 {kind:'legacy-source-assertion',source:'Effect.java',sha256:'9a0490a6ac09955c63105b4b6e109931a12d6f8e4e563ee931a79a1a14b7c37f',lines:'6960-6974;7211-7309',observed:false}
]);
const ordinary=['Opportunist','Heavy Hitter','Dragon Talon','Power of 4','Power of 5','Hyper Punch','Power of 4+','Power of 5+','Nosedive','Super Bolt','Psyburst','Fury of 5','Three Force','Full Power','Demolish','Extinction','Super Arrow','Super Tackle','Super Voice','Unity Power','4 Up','Beast Power','Try Hard','5 Up'];
const hp=['Absorb','Vitality Drain','Poisonous Mist','Downpour','Big Eater','Hyper Drain'];
const statuses={
 'Paralyze':{kind:'paralyze',duration:3,noteDuration:2,applicationModel:'legacy-application-constants-v1',immune:['Dragon','Electric','Fairy','Flying','Ghost','Poison','Psychic','Steel']},
 'Paralyze+':{kind:'paralyze',duration:11,noteDuration:10,applicationModel:'legacy-application-constants-v1',immune:['Dragon','Electric','Fairy','Flying','Ghost','Poison','Psychic','Steel']},
 'Shock Attack':{kind:'paralyze',duration:5,noteDuration:4,applicationModel:'legacy-application-constants-v1',immune:['Dragon','Electric','Fairy','Flying','Ghost','Poison','Psychic','Steel']},
 'Lightning':{kind:'paralyze',duration:2,noteDuration:1,applicationModel:'legacy-application-constants-v1',damage:true,immune:['Dragon','Electric','Fairy','Flying','Ghost','Poison','Psychic','Steel']},
 'Quake':{kind:'paralyze',duration:2,noteDuration:1,applicationModel:'legacy-application-constants-v1',damage:true,immune:['Dragon','Electric','Fairy','Flying','Ghost','Poison','Psychic','Steel']},
 // Player model only (Claude 2026-10-30): Shuffle Move applies paralysis for 6 with Paralyze's immunities (marked there as a guess).
 'Dragon Shriek':{kind:'paralyze',duration:6,noteDuration:5,applicationModel:'legacy-application-constants-v1',damage:true,immune:['Dragon','Electric','Fairy','Flying','Ghost','Poison','Psychic','Steel'],playerModel:true},

 'Spookify':{kind:'fear',duration:3,immune:['Bug','Dark','Dragon','Fighting','Grass','Ground','Ice','Poison','Rock','Steel']},
 'Spookify+':{kind:'fear',duration:7,immune:['Bug','Dark','Dragon','Fighting','Grass','Ground','Ice','Poison','Rock','Steel']},
 'Freeze':{kind:'frozen',duration:3,immune:['Electric','Fairy','Fighting','Fire','Ghost','Ice','Poison','Psychic','Steel']},
 'Poison':{kind:'poison',duration:7,immune:['Ghost','Ground','Poison','Rock','Steel']},
 'Nap Time':{kind:'sleep',duration:2,immune:['Dark','Dragon','Fighting','Ghost','Grass','Ice','Rock','Steel']},
 'Burn':{kind:'burn',duration:3,immune:['Dragon','Fire','Ghost','Ground','Poison','Rock','Water']},
 'Burn+':{kind:'burn',duration:10,immune:['Dragon','Fire','Ghost','Ground','Poison','Rock','Water']},
 'Freeze+':{kind:'frozen',duration:7,immune:['Electric','Fairy','Fighting','Fire','Ghost','Ice','Poison','Psychic','Steel']},
 'Sleep Charm':{kind:'sleep',duration:3,immune:['Dark','Dragon','Fighting','Ghost','Grass','Ice','Rock','Steel']}
};
const boardEffects={
 'Stabilize':{target:'priority',kind:'priority',cap:1,damage:false,phase:'before-main-score'},
 'Stabilize+':{target:'priority',kind:'priority',cap:2,damage:false,phase:'before-main-score'},
 'Stabilize++':{target:'priority',kind:'priority',cap:5,damage:false,phase:'before-main-score'},
 'Transform':{target:'same-species',kind:'replace',cap:3,damage:false,phase:'before-main-score',replacementKind:'other-support'},
 'Barrier Break':{target:'frozen',kind:'unfreeze',cap:36,damage:false,phase:'before-main-score',qualification:'Attributed all-barrier description/comment selected; malformed Java coordinate loop not ported.'},
 'Disrupt Buster':{target:'frozen-or-disruption',kind:'ordinary-erase',cap:36,damage:false,phase:'before-main-score'},
 'Dragon Sweep':{target:'non-support',kind:'force-erase',cap:2,damage:true,phase:'before-main-score'},
 "Rock Break":{"target":"rock","kind":"force-erase","cap":1,"damage":true,"phase":"after-main-score"},
 "Cloud Clear":{"target":"cloud","kind":"uncloud","cap":1,"damage":true,"phase":"after-main-score"},
 "Block Smash":{"target":"block","kind":"ordinary-erase","cap":1,"damage":true,"phase":"after-main-score"},
 "Eject":{"target":"non-support","kind":"ordinary-erase","cap":1,"damage":true,"phase":"after-main-score"},
 "Barrier Bash":{"target":"frozen","kind":"unfreeze","cap":1,"damage":true,"phase":"after-main-score"},
 "Rock Break+":{"target":"rock","kind":"force-erase","cap":3,"damage":false,"phase":"before-main-score"},
 "Rock Break++":{"target":"rock","kind":"force-erase","cap":5,"damage":false,"phase":"before-main-score"},
 "Cloud Clear+":{"target":"cloud","kind":"uncloud","cap":3,"damage":false,"phase":"before-main-score"},
 "Cloud Clear++":{"target":"cloud","kind":"uncloud","cap":5,"damage":false,"phase":"before-main-score"},
 "Block Smash+":{"target":"block","kind":"force-erase","cap":3,"damage":false,"phase":"before-main-score"},
 "Block Smash++":{"target":"block","kind":"force-erase","cap":5,"damage":false,"phase":"before-main-score"},
 "Eject+":{"target":"non-support","kind":"force-erase","cap":3,"damage":false,"phase":"before-main-score"},
 "Eject++":{"target":"non-support","kind":"force-erase","cap":5,"damage":false,"phase":"before-main-score"},
 "Barrier Bash+":{"target":"frozen","kind":"unfreeze","cap":3,"damage":false,"phase":"before-main-score"},
 "Barrier Bash++":{"target":"frozen","kind":"unfreeze","cap":5,"damage":false,"phase":"before-main-score"},
 "Swap":{"target":"disruptions","kind":"replace","cap":1,"damage":false,"phase":"before-main-score","replacementKind":"pokemon"},
 "Swap+":{"target":"disruptions","kind":"replace","cap":3,"damage":false,"phase":"before-main-score","replacementKind":"pokemon"},
 "Rockify":{"target":"non-support","kind":"replace","cap":2,"damage":false,"phase":"before-main-score","replacementKind":"rock"},
 "Rockify+":{"target":"non-support","kind":"replace","cap":10,"damage":false,"phase":"before-main-score","replacementKind":"rock"},
 "Blockify+":{"target":"non-support","kind":"replace","cap":10,"damage":false,"phase":"before-main-score","replacementKind":"block"},
 "Prospector":{"target":"rock","kind":"replace","cap":1,"damage":false,"phase":"before-main-score","replacementKind":"coin"},
 "Alchemist":{"target":"block","kind":"replace","cap":1,"damage":false,"phase":"before-main-score","replacementKind":"coin"},
 "Quirky":{"target":"same-species","kind":"force-erase","cap":1,"damage":false,"phase":"before-main-score"},
 "Quirky+":{"target":"same-species","kind":"force-erase","cap":2,"damage":false,"phase":"before-main-score"},
 "Quirky++":{"target":"same-species","kind":"force-erase","cap":5,"damage":false,"phase":"before-main-score"},
 "Hide and Seek":{"target":"same-species","kind":"force-erase","cap":7,"damage":false,"phase":"before-main-score"},
 "Shot Out":{"target":"non-support","kind":"force-erase","cap":2,"damage":true,"phase":"after-main-score"},
 "Eliminate":{"target":"non-support","kind":"force-erase","cap":36,"damage":false,"phase":"before-main-score"},
 "Block Off":{"target":"block","kind":"force-erase","cap":10,"damage":false,"phase":"before-main-score"},
 "Destruction":{"target":"block","kind":"ordinary-erase","cap":1,"damage":true,"phase":"after-main-score"},
 "Rock Shot \u03b1":{"target":"rock","kind":"force-erase","cap":7,"damage":true,"phase":"after-main-score"},
 "Barrier Shot \u03a9":{"target":"frozen","kind":"unfreeze","cap":7,"damage":true,"phase":"after-main-score"},
 'Barrier Shot':{kind:'unfreeze',cap:2,target:'frozen',damage:true},
 'Block Shot':{kind:'ordinary-erase',cap:2,target:'block',damage:true},
 'Rock Shot':{kind:'force-erase',cap:2,target:'rock',damage:true},
 'Swap++':{kind:'replace',cap:5,target:'disruptions',damage:false},
 'Blockify':{kind:'replace',cap:2,target:'non-support',damage:false}
};
const shapeSpecs={'Cross Attack':{kind:'cross',factors:[3,3.3,3.6,4.2,4.5]},'Cross Attack+':{kind:'cross',factors:[4,4.4,4.8,6,12]},'L-Boost':{kind:'L',factors:[3,3.3,3.6,4.2,4.5]},'T-Boost':{kind:'T',factors:[3,3.3,3.6,4.2,4.5]}};
const streakSpecs={
 'Hitting Streak':{base:1.2,cap:2,slFactors:[1,1,1,1,1]},'Damage Streak':{base:1.2,cap:2,slFactors:[1,1.1,1.3,1.5,2]},'Hitting Streak+':{base:1.5,cap:10,slFactors:[1,1,1,1,1]},'Hammering Streak':{base:1.5,cap:3,slFactors:[1,1.5,2,2.5,3]},'Toxic Stress':{base:1.5,cap:3,slFactors:[1,1,1,1,1]},'Up, Up, Up':{base:2,cap:20,slFactors:[1,1,1,1,1]}
};
const additiveSpecs={'Crowd Control':{target:'same-species'},'Crowd Control+':{target:'same-species'},'Crowd Power':{target:'same-species'},'Counterattack':{target:'disruptions',typeEffective:true},'Counterattack+':{target:'disruptions',typeEffective:true},'Flash Mob':{target:'same-base-type'}};
const comboSpecs={
 'Brute Force':{types:'not-very-effective',variant:true,laterFactor:2},'Relentless':{types:'all',status:'any',variant:true,laterFactor:1.2},
 'Pyre':{types:['Fire'],presence:'Fire'},'Dancing Dragons':{types:['Dragon'],presence:'Dragon'},'Sinister Power':{types:['Dark'],presence:'Dark'},
 'Pummel':{types:['Fighting']},'Pixie Power':{types:['Fairy']},'Double Normal':{types:['Normal']},'Sky Blast':{types:['Flying']},'Poison Pact':{types:['Poison']},'Ice Dance':{types:['Ice']},'Ground Forces':{types:['Ground']},'Big Wave':{types:['Water']},'Conduction':{types:['Electric']},'Metal Combo':{types:['Steel']},'Phantom Combo':{types:['Ghost']},'Shadow Dance':{types:['Ghost']},'Typeless Combo':{types:'all'},'Leaf Combo':{types:['Grass']},'Rock Combo':{types:['Rock']},'Bug Combo':{types:['Bug']},'Psychic Combo':{types:['Psychic']},
 'Paralysis Combo':{types:'all',status:'paralyze'},'Sleep Combo':{types:'all',status:'sleep'},'Poison Rush':{types:'all',status:'poison'}
};
const conditions={'Hyper Bolt':{afterMax:3,timeMax:10000},'Last-Ditch Effort':{afterMax:3,timeMax:10000},'Swarm':{afterMax:3,timeMax:10000},'Steely Resolve':{afterMax:3,timeMax:10000},'Final Effort':{afterMax:0,timeMax:3000}};
const delaySpecs={'Chill':1,'Astonish':1,'Flap':1,'Whirlpool':1,'Constrict':2,'Fascinate':1,'Shadow Shock':1,'Crushing Step':1,'Power Hug':1,'Daunt':1,'Sand Sport':2};
const resetSpecs=['Mind Zap','Possession','Calm Down'];
const chanceSpecs={'Cheer':{points:5,model:'cheer-add-five-percentage-points-v1'},'Super Cheer':{points:100,model:'super-cheer-guarantee-v1'}};
const gaugeSpecs={'Mega Boost':3,'Mega Boost+':6,'Mega Boost++':9};
// Player-facing models (Claude 2026-10-30), active only when ruleContext.playerSkillModel names this version.
// Sources: Effect.java (Shuffle Move) gates; Bulbapedia Risk-Taker Rand(base/3, base*3)*bonus; AGM "first check"
// rule (a skill whose required board element or visible counter is absent does not trigger).
export const PLAYER_SKILL_MODEL='player-skill-models-v1';
const playerModels={
 'Risk-Taker':'random-factor',          // factor uniform in [1/3, 3] times the SL bonus
 'Swat':'type-gated-effective',         // vs Flying/Bug/Fairy the match counts as super effective, times the SL bonus
 'Prank':'needs-visible-counter',       // only moves disruption timers
 'Cloud Shot':'needs-cloud',            // requires black clouds on the board
 'Blindside':'needs-non-support',       // requires non-support Pokémon on the board
 'Cheer':'next-action-only',            // boosts the next action's skill roll, outside this action
 'Super Cheer':'next-action-only'
};
const SWAT_TARGETS=['Flying','Bug','Fairy'];
function playerEligibility(s,m,record,id,c,model){
 if(s.combat.comboIndex!==1)return 'outside-initial-skill-window';
 if(record.parameters.activation.bySL[0][rateIndex(m,c)]===0)return 'base-zero-ineligible';
 if(model==='next-action-only')return 'effect-outside-current-action';
 if(model==='needs-visible-counter'){const d=s.battle.disruptionState;if(d?.state==='known'&&Array.isArray(d.counters)&&!d.counters.length)return 'required-visible-counter-absent';fail('skill-transition-unresolved','team.activeSkill',`${id}: disruption timing is not modelled`);}
 if(model==='needs-cloud'){if(s.board.some(cell=>cell.cloud))fail('skill-transition-unresolved','team.activeSkill',`${id}: cloud removal is not modelled`);return 'required-target-absent';}
 if(model==='needs-non-support'){const own=new Set(s.team.members.map(x=>x?.pokemonId).filter(Boolean));if(s.team.fifthSupport?.state==='known')own.add(s.team.fifthSupport.value?.pokemonId??s.team.fifthSupport.value);
  if(s.board.some(cell=>cell.icon.kind==='pokemon'&&!own.has(cell.icon.pokemonId)))fail('skill-transition-unresolved','team.activeSkill',`${id}: non-support erasure is not modelled`);return 'required-target-absent';}
 if(model==='type-gated-effective'&&!SWAT_TARGETS.includes(s.battle.opponentType.value))return 'required-enemy-type-absent';
 return null;
}
const families=new Map([...Object.keys(delaySpecs).map(id=>[id,'disruption-suppression-intent']),...resetSpecs.map(id=>[id,'disruption-reset-intent']),['Goad','disruption-program-event-only'],...Object.keys(chanceSpecs).map(id=>[id,'declared-recipient-chance']),...Object.keys(shapeSpecs).map(id=>[id,'two-line-next-match-carry']),...Object.keys(gaugeSpecs).map(id=>[id,'gauge-event-only']),...Object.keys(streakSpecs).map(id=>[id,'successful-streak']),...Object.keys(additiveSpecs).map(id=>[id,'count-additive']),...Object.keys(comboSpecs).map(id=>[id,'chain-type-modifier']),...ordinary.map(id=>[id,'ordinary']),...hp.map(id=>[id,'hp-override']),...Object.keys(statuses).map(id=>[id,'status-application']),...Object.keys(boardEffects).map(id=>[id,'board-effect']),...Object.keys(conditions).map(id=>[id,'remaining-condition']),['Non Stop+','successful-streak']]);
const receiptCases={
 ...Object.fromEntries(Object.keys(delaySpecs).map(id=>[id,[`fix1 delay ${id} emits sourced suppression intent without universal paralysis`]])),
 ...Object.fromEntries(resetSpecs.map(id=>[id,[`fix1 reset ${id} captures current to max without altering scheduled program`]])),
 'Goad':['fix1 Goad requires exact program payload and delegates program-changing main score'],
 ...Object.fromEntries(Object.keys(chanceSpecs).map(id=>[id,[`fix1 chance ${id} installs one declared receiver effect using emitter roll`]])),
 ...Object.fromEntries(Object.keys(shapeSpecs).map(id=>[id,[`fix1 shape ${id} independent two lines current SL and one next-match SL1 carry`]])),
 ...Object.fromEntries(Object.keys(gaugeSpecs).map(id=>[id,[`fix1 gauge ${id} emits sourced icon contribution and delegates type-changing main score`]])),
 ...Object.fromEntries(['Paralyze','Paralyze+','Shock Attack','Lightning','Quake'].map(id=>[id,[`fix1 legacy application ${id} retains source duration without universal minus one`]])),
 ...Object.fromEntries(['Stabilize','Stabilize+','Stabilize++'].map(id=>[id,[`fix1 priority ${id} resolves distinct source classes without reusing layered cells`]])),
 'Transform':['fix1 Transform uses cap3 and one shared different configured support identity, not per-target species draws'],
 ...Object.fromEntries(Object.keys(streakSpecs).map(id=>[id,[`fix1 streak ${id} source progression cap SL and reset`]])),
 ...Object.fromEntries(Object.keys(additiveSpecs).map(id=>[id,[`fix1 additive ${id} count source unit type and AP Up policy`]])),
 ...Object.fromEntries(Object.keys(comboSpecs).map(id=>[id,[comboSpecs[id].variant?`fix1 conditional combo ${id} separates initial SL factor from later base`:`fix1 combo ${id} one activation installs current and later type modifier once`]])),
 ...Object.fromEntries(Object.keys(statuses).filter(id=>!['Burn','Burn+','Freeze+','Sleep Charm','Paralyze','Paralyze+','Shock Attack','Lightning','Quake'].includes(id)).map(id=>[id,[`fix1 status ${id} application immunity and occupied gate`]])),
 ...Object.fromEntries(Object.keys(conditions).filter(id=>id!=='Hyper Bolt').map(id=>[id,[`fix1 condition ${id} move and timed thresholds`]])),
 ...Object.fromEntries(Object.keys(boardEffects).filter(id=>!['Barrier Shot','Block Shot','Rock Shot','Swap++','Blockify','Stabilize','Stabilize+','Stabilize++','Transform'].includes(id)).map(id=>[id,[`fix1 board ${id} exact cap operation and source phase`]])),
 ...Object.fromEntries(ordinary.filter(id=>!['Opportunist','Heavy Hitter','Dragon Talon','Power of 4','Power of 5'].includes(id)).map(id=>[id,[`fix1 ordinary ${id} all SL branches and source size gate`]])),
 'Opportunist':['Opportunist successful source factor at SL1 contributes 150'],
 'Heavy Hitter':['Heavy Hitter successful source factor at SL5 contributes 405'],
 'Dragon Talon':['Dragon Talon successful source factor at SL1 contributes 150'],
 'Power of 4':['Power of 4 successful source factor at SL3 contributes 405'],
 'Power of 5':['Power of 5 successful source factor at SL4 contributes 630'],
 'Absorb':['Absorb success/failure jointly select raw realized damage and separate HP reduction','no HP bar successful Absorb is zero, failed branch remains normal, KO not applicable'],
 'Hyper Drain':['Hyper Drain source base-zero mo3 stays ordinary; mo4 successful override remains 10 percent'],
 'Burn':['Burn sourced status application contributes immediate factor and unconsumed duration'],
 'Burn+':['Burn+ SL5 55 percent strict boundary controls immediate Fire status boost with one draw'],
 'Freeze+':['Freeze+ base-zero remains ineligible with pending Super Cheer and zero RNG','Freeze+ sourced status application contributes immediate factor and unconsumed duration'],
 'Sleep Charm':['Sleep Charm sourced status application contributes immediate factor and unconsumed duration'],
 'Hyper Bolt':['Hyper Bolt four pre-consumption moves enables SL4 x10.5; five does not','Hyper Bolt timed source threshold requires explicit event state'],
 'Non Stop+':['Non Stop+ third success SL3 uses 8 times 1.3 and first success 2 times 1.3','Non Stop+ same-skill failure resets streak to zero'],
 'Swap++':['Swap++ replaces at most five distinct Rocks Blocks Coins preserving layers, not barrier-only Pokemon'],
 'Blockify':['Blockify replaces at most two configured non-support Pokemon; keeps frozen cloud and explicit legacy variant'],
 ...Object.fromEntries(['Vitality Drain','Poisonous Mist','Downpour','Big Eater'].map(id=>[id,[`${id} uses reconciled HP10 percent branch replacing ordinary damage`]])),
 ...Object.fromEntries(['Barrier Shot','Block Shot','Rock Shot'].map(id=>[id,[`${id} shares activation with two distinct target event and correct operation`]]))
};
/** Actual immutable per-rule/platform/model join, separate from Task2 inventory.
 * caseReceipts point to independent fixture/test branches, not observed game traces. */
export const SKILL_CAPABILITIES=freeze([...families].flatMap(([ruleId,family])=>['Mobile','3DS'].map(platform=>({
 ruleId,platform,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,modelVersion:SKILL_MODEL_VERSION,
 handler:resolveSkill,scope:'conditional-match-skill-only',family,wholeActionComplete:false,
 semantics:{effectModel:clone(boardEffects[ruleId]??statuses[ruleId]??shapeSpecs[ruleId]??comboSpecs[ruleId]??streakSpecs[ruleId]??additiveSpecs[ruleId]??conditions[ruleId]??{family}),eligibility:'hard source gates then strict draw<probability; initial-match legacy window; base-zero protected',order:'immediate status/replacement, one realized main score, deferred board-event intents; status clock unresolved'},
 caseReceipts:[{fixture:'fixtures/skills.json',test:'tests/skills.test.mjs',kind:'independent-source-table-and-hand-derived-branches',caseIds:receiptCases[ruleId],observed:false}],
 sourceRecord:getRule(ruleId,platform,RULES_VERSION),observedTraceCount:0,platformApplicability:'source-selected-model; current-game-uncertified'
}))));
const genuineGaps={
 'Risk-Taker':{code:'risk-taker-probability-law',detail:'Legacy NumberSpan min/mean/max and source range do not establish the exact realized factor law; no uniform endpoint inference.',source:'Effect.java308-337; companion note54'},
 'Prank':{code:'prank-counter-probability-law',detail:'Source integer counter1..max supplies endpoints only; exact probability law and application/decrement order remain unresolved.',source:'Effect.java1024-1029; companion note49'},
 'Fearless':{code:'fearless-type-normalization-conflict',detail:'Normal-only x4 and initial SL note conflicts with Java Ghost-enemy/all-type effectiveness normalization; affected recipients/initial-later semantics need reconciliation.',source:'Effect.java783-870; companion note24'},
 'Swat':{code:'swat-gate-recipient-conflict',detail:'Psychic x2 note conflicts with Java enemy Flying/Bug/Fairy gate and those attacking types; no unqualified scalar fallback.',source:'Effect.java871-889; companion note70'},
 'Dragon Shriek':{code:'dragon-shriek-guessed-immunity',detail:'Legacy immunity explicitly guessed; duration note5 versus application6 and true eligibility need selected evidence, not arbitrary caller support.',source:'Effect.java3411-3435; companion note22'},
 'Blindside':{code:'blindside-target-damage-conflict',detail:'Attributed same-species extra icons/SL boost conflicts with Java non-support targets and missing score override.',source:'Effect.java3947-3983; Sobble skill135'},
 'Cloud Shot':{code:'cloud-shot-operation-conflict',detail:'Cloud selector calls unfreeze instead of uncloud; intended cloud removal/order is not silently repaired as verified behavior.',source:'Effect.java3862-3904'}
};
const dependencies={
 'ordinary':['Task3/6: apply pending main erase, ordering, cascades; unresolved history-reset branches remain blockers'],
 'hp-override':['Task6: latest realized HP and complete action/terminal ordering; pending main erase'],
 'status-application':['Task6: explicit application-time/decrement/evolution-stall clock; pending main erase'],
 'board-effect':['Task3/6: source-ordered pending erase/unfreeze/uncloud, timing, claim invalidation and match re-evaluation'],
 'remaining-condition':['Task6: supply supported before/after move consumption or actual timed swap-complete eligibility event'],
 'successful-streak':['Task6: supply source-supported history event; failed/ineligible different-skill and intermove/reset semantics remain blockers'],
 'count-additive':['Task6: exact before-main-score active/claimed/frozen snapshot; unresolved fractional bonus/HP rounding blocks'],
 'chain-type-modifier':['Task6: chainId lifetime/end cleanup and supported stacking; Task5 consumes helper for actual evolved recipient type'],
 'two-line-next-match-carry':['Task3/6: valid static claims, ordered next-match consumption; Task5 persistent/cumulative Mega exceptions remain blockers'],
 'gauge-event-only':['Task5: bonus gauge threshold/evolution/current-type/main-score plus separate ordinary matched gauge'],
 'disruption-suppression-intent':['Task6: apply captured move suppression with real status/program/event clock; no universal PARALYZE substitute'],
 'disruption-reset-intent':['Task6: apply captured counter reset and reconcile queued program events at supported phase'],
 'disruption-program-event-only':['Task6: execute exact identified program at supported phase then resolve main score'],
 'declared-recipient-chance':['Task6: exact declared recipient event; no-skill/hard-ineligible/later/stacking and unknown retirement remain incomplete']
};
/** Exhaustive module-owned implementation disposition, not a mutable Task2 record.
 *155 conditional kernels +7 named genuine source gaps +1 known outside output.
 * Source preparation categories and downstream composition are not handler flags.
 */
export const SKILL_DISPOSITIONS=freeze(listRules('skill','Mobile',RULES_VERSION).map(record=>{
 const family=families.get(record.id),gap=genuineGaps[record.id];
 return {ruleId:record.id,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,modelVersion:SKILL_MODEL_VERSION,platforms:['Mobile','3DS'],implementation:family?'conditional-kernel':record.id==='Good Luck'?'outside-action-output':'source-semantic-gap',family:family??(record.id==='Good Luck'?'item-drop-outside-output':'unresolved'),handler:family?resolveSkill:null,evidence:record.evidence,caseReceipts:receiptCases[record.id]??[],gaps:gap?[gap]:[],dependencies:family?dependencies[family]:[],observedTraceCount:0,wholeActionComplete:false};
}));
function contextCheck(s,c){
 if(s?.schemaVersion!==1||!['moves','timed'].includes(s?.rules?.mode)||!object(c)||c.rulesVersion!==RULES_VERSION||c.dataVersion!==DATA_VERSION||!['Mobile','3DS'].includes(c.platform)||c.skillModel!==SKILL_MODEL_VERSION||c.damageModel!==DAMAGE_MODEL_VERSION||s?.rules?.rulesVersion!==c.rulesVersion||s?.rules?.platform!==c.platform||s?.provenance?.dataVersion!==DATA_VERSION)fail('skill-context-unresolved','ruleContext');
 if(!integer(s?.combat?.comboIndex,1)||s.combat.phase!=='match-resolution')fail('combat-phase-required','combat');
 if(!Array.isArray(s.rules.items)||s.rules.items.some(x=>x!=='attack-power-up')||new Set(s.rules.items).size!==s.rules.items.length)fail('item-effect-unresolved','rules.items');
}
function memberFor(s,id){
 const t=s.team;if(!object(t)||t.supportCount?.state!=='known'||![3,4].includes(t.supportCount.value)||!Array.isArray(t.members)||t.members.length!==4||!Array.isArray(t.defaultSupports)||!Array.isArray(t.nonSupports))fail('support-roles-required','team');
 const members=[];for(let i=0;i<t.supportCount.value;i++){
  const m=t.members[i];if(m==='__empty__'){for(const d of t.defaultSupports.filter(x=>x.slot===i))members.push(d.member);}else members.push(m);
 }
 members.push(...t.nonSupports);if(t.fifthSupport?.state==='known')members.push(t.fifthSupport.value);
 const matches=members.filter(m=>m?.pokemonId===id);
 if(!matches.length)fail('member-required','team');
 // Repeated roles are permitted only if all consumed metadata agree exactly.
 const m=matches[0];if(matches.some(x=>JSON.stringify(x)!==JSON.stringify(m)))fail('member-conflict','team');
 if(!object(m.reference)||m.reference.id!==id||m.type!==m.reference.type||!Array.isArray(m.reference.skills))fail('member-skill-required','team');
 return m;
}
function matchCheck(s,m){
 assertBoard(s.board);assertKnownState(s.board);
 if(!object(m)||!integer(m.length,3,6)||!Array.isArray(m.indices)||m.indices.length!==m.length||new Set(m.indices).size!==m.length||!['horizontal','vertical'].includes(m.orientation)||!['pokemon','coin'].includes(m.icon?.kind))fail('match-required','match');
 const step=m.orientation==='horizontal'?1:6;
 for(let j=0;j<m.length;j++){
  const i=m.indices[j];if(!integer(i,0,35)||i!==m.indices[0]+j*step||(m.orientation==='horizontal'&&Math.floor(i/6)!==Math.floor(m.indices[0]/6))||iconKey(s.board[i].icon)!==iconKey(m.icon)||!['normal','highlighted'].includes(phaseOf(s.board[i],i))||s.board[i].state.active||s.board[i].state.claimed)fail('match-required','match.indices');
 }
 if(m.start?.row!==Math.floor(m.indices[0]/6)||m.start?.column!==m.indices[0]%6)fail('match-required','match.start');
 for(const i of [m.indices[0]-step,m.indices.at(-1)+step])if(i>=0&&i<36&&(m.orientation==='vertical'||Math.floor(i/6)===m.start.row)&&iconKey(s.board[i].icon)===iconKey(m.icon)&&['normal','highlighted'].includes(phaseOf(s.board[i],i)))fail('nonmaximal-match','match.indices');
}
function historyFor(s){
 const h=s.skillHistory;if(h?.state!=='known'||!object(h.values))fail('skill-history-required','skillHistory');
 const v=h.values;if(!(v.lastSkillId===null||typeof v.lastSkillId==='string')||!integer(v.successfulStreak)||((v.lastSkillId===null)!==(v.successfulStreak===0))||!Object.hasOwn(v,'pendingChance')||!Array.isArray(v.comboModifiers)||!Object.hasOwn(v,'shapeCarry'))fail('skill-history-required','skillHistory.values');
 if(v.comboModifiers.length>1)fail('combo-stacking-unresolved','skillHistory.values.comboModifiers');
 const p=v.pendingChance;if(p!==null&&(!object(p)||!['Cheer','Super Cheer'].includes(p.sourceSkill)||p.percentagePoints!==(p.sourceSkill==='Cheer'?5:100)||p.consume!=='next-match'||(p.model!==chanceSpecs[p.sourceSkill]?.model||p.rulesVersion!==RULES_VERSION||p.dataVersion!==DATA_VERSION||p.modelVersion!==SKILL_MODEL_VERSION)))fail('chance-modifier-unresolved','skillHistory.values.pendingChance');
 return v;
}
/** Read one source-validated installed same-chain modifier for Task5/current evolved type.
 * Caller supplies the actual current Pokemon type. No skill is rolled/installed here.
 * combat.chainId is transient bookkeeping; expiry/chain-end cleanup is an explicit
 * engine obligation. Arbitrary factors/types, stale identity and stacking block. */
export function comboDamageMultiplier(s,type,c){
 contextCheck(s,c);if(!TYPES.includes(type))fail('type-required','attackerType');
 const history=historyFor(s),mods=history.comboModifiers,carry=history.shapeCarry;
 let shapeFactor=1;if(carry!==null){
  if(!object(carry)||!Object.hasOwn(shapeSpecs,carry.sourceSkillId)||carry.factor!==shapeSpecs[carry.sourceSkillId].factors[0]||carry.targetComboIndex!==2||carry.modelVersion!==SKILL_MODEL_VERSION||carry.rulesVersion!==RULES_VERSION||carry.dataVersion!==DATA_VERSION)fail('shape-carry-unresolved','skillHistory.values.shapeCarry');
  if(typeof s.combat.chainId!=='string'||carry.chainId!==s.combat.chainId)fail('combo-chain-stale','skillHistory.values.shapeCarry');
  if(s.combat.comboIndex>2)fail('shape-carry-sequence-unresolved','skillHistory.values.shapeCarry');
  if(mods.length)fail('combo-stacking-unresolved','skillHistory.values');
  if(s.combat.comboIndex===2)shapeFactor=carry.factor;
 }
 if(!mods.length)return shapeFactor;
 if(typeof s.combat.chainId!=='string'||!s.combat.chainId.trim())fail('combo-chain-required','combat.chainId');
 let factor=1;for(const m of mods){
  if(!object(m)||!Object.hasOwn(comboSpecs,m.sourceSkillId)||!integer(m.sl,1,5)||m.lifetime!=='chain-end'||m.installedAtCombo!==1||m.rulesVersion!==RULES_VERSION||m.dataVersion!==DATA_VERSION||m.modelVersion!==SKILL_MODEL_VERSION)fail('combo-modifier-unresolved','skillHistory.values.comboModifiers');
  if(m.chainId!==s.combat.chainId)fail('combo-chain-stale','skillHistory.values.comboModifiers');
  const spec=comboSpecs[m.sourceSkillId],expected=comboInitialFactor(m.sourceSkillId,m.sl,c);
  if(spec.variant&&(c.comboVariantModel!=='attributed-initial-sl-later-base-v1'||m.variantModel!==c.comboVariantModel||m.laterFactor!==spec.laterFactor))fail('combo-variant-model-required','ruleContext.comboVariantModel');
  if(m.factor!==expected||JSON.stringify(m.types)!==JSON.stringify(comboTypes(s,m.sourceSkillId)))fail('combo-modifier-unresolved','skillHistory.values.comboModifiers');
  if(m.types==='all'||m.types.includes(type))factor*=spec.variant&&s.combat.comboIndex>1?m.laterFactor:m.factor;
 }
 return factor;
}
function comboTypes(s,id){return comboSpecs[id].types==='not-very-effective'?TYPES.filter(type=>typeMultiplier(type,tagged(s.battle.opponentType,'battle.opponentType',x=>TYPES.includes(x)))<1):clone(comboSpecs[id].types);}
function comboInitialFactor(id,sl,c){const base=getRule(id,c.platform,c.rulesVersion).parameters.effect.bySL[sl-1];return id==='Brute Force'?2*base:base;}
function disruptionCounter(s,id){
 const outer=s.battle.disruptionState,ctx=s.combat.disruptionContext;
 if(!object(ctx)||ctx.model!=='attributed-visible-move-counter-v1'||typeof ctx.counterId!=='string'||!ctx.counterId.trim())fail('disruption-context-required','combat.disruptionContext');
 if(outer?.state!=='known'||!Array.isArray(outer.counters)||!(integer(outer.phase)||(typeof outer.phase==='string'&&outer.phase.trim()))||ctx.phase!==outer.phase)fail('disruption-phase-required','battle.disruptionState');
 const ids=new Set();for(let i=0;i<outer.counters.length;i++){
  const counter=outer.counters[i];if(!object(counter)||typeof counter.id!=='string'||!counter.id.trim()||ids.has(counter.id)||!['moves','combos','time-ms'].includes(counter.kind)||typeof counter.visible!=='boolean')fail('disruption-counter-required',`battle.disruptionState.counters.${i}`);
  ids.add(counter.id);const current=tagged(counter.current,`battle.disruptionState.counters.${i}.current`,integer),max=tagged(counter.max,`battle.disruptionState.counters.${i}.max`,integer);if(current>max)fail('disruption-counter-range','battle.disruptionState.counters');
 }
 const selected=outer.counters.find(x=>x.id===ctx.counterId);if(!selected)fail('disruption-counter-required','combat.disruptionContext.counterId');
 if(selected.kind!=='moves')fail('disruption-counter-kind-unresolved','battle.disruptionState.counters','Selected duration/reset applicability for combos or time-ms is not established by the move-counter model.');
 if(outer.counters.filter(x=>x.visible&&x.kind==='moves').length>1)fail('disruption-selection-unresolved','battle.disruptionState.counters');
 if(!selected.visible&&!['Shadow Shock','Power Hug'].includes(id))fail('disruption-visibility-applicability-unresolved','battle.disruptionState.counters');
 return {counter:selected,phase:outer.phase,context:ctx};
}
function hasPresentType(s,type){
 for(const cell of s.board)if(cell.icon.kind==='pokemon'&&currentType(s,memberFor(s,cell.icon.pokemonId)).type===type)return true;
 const t=s.team;for(let slot=0;slot<t.supportCount.value;slot++){
  const m=t.members[slot]==='__empty__'?t.defaultSupports.find(d=>d.slot===slot)?.member:t.members[slot];
  if(m?.pokemonId&&currentType(s,m).type===type)return true;
 }
 for(let slot=0;slot<t.supportCount.value;slot++)if(t.members[slot]===null||(t.members[slot]==='__empty__'&&!t.defaultSupports.some(d=>d.slot===slot)))fail('combo-presence-unresolved','team');
 return false;
}
function statusFactor(s,type){
 const status=s.battle?.status;
 const definitions={none:[1,null],burn:[1.5,'Fire'],sleep:[1.2,'all'],fear:[1.5,'Ghost'],frozen:[1.2,'Ice'],poison:[1.5,'Poison'],paralyze:[1,null],delay:[1,null]};
 if(!object(status)||!Object.hasOwn(definitions,status.kind))fail('status-state-required','battle.status');
 if(status.kind!=='none'&&(status.duration?.state!=='known'||!integer(status.duration.value,1)))fail('status-state-required','battle.status.duration');
 const [factor,boost]=definitions[status.kind];return boost==='all'||boost===type?factor:1;
}
function currentType(s,m){
 if(s.team.mega!==null&&s.team.mega!==undefined){
  if(s.battle.mega?.state!=='known'||typeof s.battle.mega.evolved!=='boolean')fail('mega-state-required','battle.mega');
  if(s.team.members[s.team.mega.slot]?.pokemonId===m.pokemonId&&s.battle.mega.evolved){
   const ref=m.reference.megas?.find(x=>x.name===s.team.mega.name);
   if(!ref||ref.type!==s.team.mega.type)fail('mega-type-required','team.mega');return {type:ref.type,evolved:true};
  }
 }
 return {type:m.type,evolved:false};
}
function hpCheck(s){
 const has=tagged(s.battle?.hpBar,'battle.hpBar',v=>typeof v==='boolean');
 if(has)return {has:true,hp:tagged(s.battle.remainingHP,'battle.remainingHP',integer)};
 if(s.battle.remainingHP?.state!=='not-applicable')fail('hp-not-applicable','battle.remainingHP');return {has:false,hp:null};
}
function draw(rng){if(typeof rng!=='function')fail('rng-draw-required','rng');const d=rng();if(typeof d!=='number'||!Number.isFinite(d)||d<0||d>=1)fail('rng-draw-required','rng');return d;}
function select(indices,cap,c,rng,trace){
 const n=Math.min(cap,indices.length);if(indices.length>n&&c.selectionModel!=='uniform-without-replacement-v1')fail('selection-model-required','ruleContext.selectionModel');
 if(indices.length<=n)return [...indices];
 const pool=[...indices],result=[];for(let i=0;i<n;i++){const d=draw(rng),options=[...pool],selected=pool.splice(Math.floor(d*pool.length),1)[0];result.push(selected);trace.push({kind:'target-selection',draw:d,options,selected,model:c.selectionModel});}return result;
}
function otherTransformSupports(s,m){
 const t=s.team,result=[];for(let slot=0;slot<t.supportCount.value;slot++){
  const mon=t.members[slot]==='__empty__'?t.defaultSupports.find(d=>d.slot===slot)?.member:t.members[slot];
  if(!mon?.pokemonId||mon.reference?.id!==mon.pokemonId)fail('transform-support-required',`team.members.${slot}`);
  if(mon.pokemonId!==m.icon.pokemonId&&!result.some(x=>x.pokemonId===mon.pokemonId))result.push(mon);
 }
 if(!result.length)fail('transform-support-required','team');return result;
}
function prioritySelected(s,list,cap,c,rng,trace){
 const groups=[list.filter(i=>['rock','block','coin'].includes(s.board[i].icon.kind)),list.filter(i=>!['rock','block','coin'].includes(s.board[i].icon.kind)&&s.board[i].cloud),list.filter(i=>!['rock','block','coin'].includes(s.board[i].icon.kind)&&!s.board[i].cloud&&s.board[i].frozen)];
 const result=[];for(const group of groups){if(result.length>=cap)break;result.push(...select(group,cap-result.length,c,rng,trace));}return result;
}
function targets(s,m,id){
 const spec=boardEffects[id];let non;
 if(spec.target==='non-support'){
  if(s.team.nonSupports.some(x=>!object(x)||typeof x.pokemonId!=='string'||x.reference?.id!==x.pokemonId))fail('non-support-identity-required','team.nonSupports');
  non=new Set(s.team.nonSupports.map(x=>x.pokemonId));
 }
 const out=[];for(let i=0;i<36;i++){
  const cell=s.board[i];
  if(spec.target==='priority'){const isDisruption=['rock','block','coin'].includes(cell.icon.kind);const layers=Number(isDisruption)+Number(cell.cloud)+Number(cell.frozen);if(layers>0&&(cell.state.active||cell.state.claimed||m.indices.includes(i)))fail('priority-active-target-unresolved',`board.${i}`);if(layers>1&&spec.cap>1)fail('priority-overlap-unresolved',`board.${i}`);}
  if(m.indices.includes(i)||cell.state.active)continue;
  const relevant=(spec.target==='priority'&&(cell.frozen||cell.cloud||['rock','block','coin'].includes(cell.icon.kind)))||(spec.target==='frozen-or-disruption'&&(cell.frozen||['rock','block','coin'].includes(cell.icon.kind)))||(spec.target==='cloud'&&cell.cloud)||(spec.target==='same-species'&&iconKey(cell.icon)===iconKey(m.icon))||(spec.target==='frozen'&&cell.frozen)||(spec.target==='block'&&cell.icon.kind==='block')||(spec.target==='rock'&&cell.icon.kind==='rock')||(spec.target==='disruptions'&&['rock','block','coin'].includes(cell.icon.kind))||(spec.target==='non-support'&&cell.icon.kind==='pokemon'&&non.has(cell.icon.pokemonId));
  if(relevant){
   if(cell.state.claimed||phaseOf(cell,i)!=='normal')fail('target-state-unresolved',`board.${i}.state`,'Pending inactive target requires claim/movement transition before source selection.');
   out.push(i);
  }
 }
 return out;
}
function additiveCount(s,m,id,c){
 if(s.combat.countPhase!=='before-main-score')fail('count-phase-required','combat.countPhase');
 if(c.countModel!=='legacy-count-projection-v1')fail('count-model-required','ruleContext.countModel');
 const spec=additiveSpecs[id];if(spec.target!=='disruptions'&&m.indices.some(i=>s.board[i].frozen))fail('count-matched-frozen-conflict','match','Legacy active+frozen count conflicts with the attributed excluding-match note.');
 let count=0;for(let i=0;i<36;i++){
  const cell=s.board[i];
  if(spec.target==='disruptions'){
   if(['rock','block','coin'].includes(cell.icon.kind)&&!cell.state.active)count++;
  }else if(cell.icon.kind==='pokemon'&&!m.indices.includes(i)){
   const relevant=spec.target==='same-species'?cell.icon.pokemonId===m.icon.pokemonId:memberFor(s,cell.icon.pokemonId).type===memberFor(s,m.icon.pokemonId).type;
   if(relevant&&(!cell.state.active||cell.frozen||cell.state.claimed))count++;
  }
 }
 return count;
}
function shapeEligible(s,m,id,c,registered){
 if(c.shapeModel!==(registered ? REGISTERED_SHAPE_MODEL : 'agm-static-two-line-v1'))fail('shape-model-required','ruleContext.shapeModel');
 const spec=shapeSpecs[id];for(const other of registered ?? recognizeMatches(s.board)){
  if(other.orientation===m.orientation||iconKey(other.icon)!==iconKey(m.icon))continue;
  const point=m.indices.find(i=>other.indices.includes(i));if(point===undefined)continue;
  const end1=point===m.indices[0]||point===m.indices.at(-1),end2=point===other.indices[0]||point===other.indices.at(-1);
  if(spec.kind==='L'&&end1&&end2)return true;if(spec.kind==='T'&&end1!==end2)return true;
  if(spec.kind==='cross'&&!end1&&!end2)return true;
  if(spec.kind==='cross'&&c.platform==='3DS'&&m.orientation==='horizontal'&&end1&&!end2&&point%6>0&&point%6<5)return true;
 }
 return false;
}
function rateIndex(m,c){
 if(m.length===6){if(c.match6RatePolicy!=='legacy-clamp-to-five-v1')fail('activation-rate-unresolved','match.length');return 2;}return m.length-3;
}
function eligibility(s,m,record,id,list,c,registered){
 if(s.combat.comboIndex!==1)return 'outside-initial-skill-window';
 const index=rateIndex(m,c);
 const exactSize={'Super Tackle':4,'Super Voice':4,'Super Arrow':4,'Full Power':4,'Demolish':4,'Extinction':5,'Shadow Dance':5};
 if(exactSize[id]&&m.length!==exactSize[id])return 'exact-match-size-required';
 if(m.length===6&&['Power of 5','Power of 5+','5 Up','Fury of 5'].includes(id))fail('match6-family-size-unresolved','match.length','Legacy rate clamp conflicts with descriptive exact-five family; select/reconcile family gate separately.');
 if(shapeSpecs[id]&&!shapeEligible(s,m,id,c,registered))return 'required-shape-absent';
 if(record.parameters.activation.bySL[0][index]===0)return 'base-zero-ineligible';
 if(delaySpecs[id]||resetSpecs.includes(id)||id==='Goad'){
  if(s.battle.status.kind!=='none'){if(id==='Goad')fail('disruption-status-applicability-unresolved','battle.status');return 'status-occupied';}
  // Claude 2026-10-30: a battle known to have no disruption counters has no visible counter to act on.
  const none=s.battle.disruptionState?.state==='known'&&Array.isArray(s.battle.disruptionState.counters)&&!s.battle.disruptionState.counters.length;
  if(none||!disruptionCounter(s,id).counter.visible)return 'required-visible-counter-absent';
 }
 if(gaugeSpecs[id]){
  if(s.team.mega===null)return 'no-mega-slot';
  const mega=s.battle.mega;if(mega?.state!=='known'||typeof mega.evolved!=='boolean'||mega.stone?.state!=='known'||mega.stone.value!==true||mega.gauge?.state!=='known'||!integer(mega.gauge.value))fail('mega-gauge-state-required','battle.mega');
  if(mega.evolved)return 'mega-already-evolved';
  const selected=s.team.members[s.team.mega.slot];if(!selected?.pokemonId)fail('mega-member-required','team.mega');
  // The other selected parent need not expose unused skill/AP/Mega data here,
   // but unknown consumed identity/reference/base type is not a known mismatch.
   if(!object(selected.reference)||selected.reference.id!==selected.pokemonId||!TYPES.includes(selected.type)||selected.reference.type!==selected.type)fail('mega-parent-type-required',`team.members.${s.team.mega.slot}`);
   if(memberFor(s,m.icon.pokemonId).type!==selected.type)return 'mega-current-type-mismatch';
 }
 if(comboSpecs[id]){
  const spec=comboSpecs[id];if(spec.status&&(spec.status==='any'?s.battle.status.kind==='none':s.battle.status.kind!==spec.status))return 'required-status-absent';
  if(spec.presence&&!hasPresentType(s,spec.presence))return 'required-type-absent';
 }
 if(statuses[id]){if(s.battle.status.kind!=='none')return 'status-occupied';if(statuses[id].immune.includes(s.battle.opponentType.value))return 'enemy-immune';}
 if(boardEffects[id]&&!list.length)return 'required-target-absent';
 if(conditions[id]){
  if(s.rules.mode==='moves'){
   if(s.combat.conditionPhase!=='after-action-consumption')fail('condition-phase-required','combat.conditionPhase');
   const before=tagged(s.combat.movesBeforeConsumption,'combat.movesBeforeConsumption',v=>integer(v,1));
   const after=tagged(s.battle.remainingMoves,'battle.remainingMoves',integer);
   if(after!==before-1)fail('condition-consumption-mismatch','battle.remainingMoves');if(after>conditions[id].afterMax)return 'remaining-moves-condition-failed';
  }else if(s.rules.mode==='timed'){
   if(s.combat.conditionPhase!=='swap-complete')fail('condition-phase-required','combat.conditionPhase');
   if(tagged(s.battle.remainingTimeMs,'battle.remainingTimeMs',integer)>conditions[id].timeMax)return 'remaining-time-condition-failed';
  }else fail('battle-mode-required','rules.mode');
 }
 return null;
}
/** Deterministic or sampled realized branch. RNG values0<=draw<1; p0 never draws,
 * p1 always activates without drawing. One activation drives damage+status/targets.
 * Atomic incomplete returns the detached input and no realized damage/partial edits;
 * trace/attempted draws remain diagnostics. Caller discards the RNG trial on failure. */
export function resolveSkill(combatState,match,ruleContext,rng){
 return resolveSkillCore(combatState,match,ruleContext,rng,null);
}
function resolveSkillCore(combatState,match,ruleContext,rng,registered){
 const result={status:'incomplete',inputRevision:combatState?.revision,scope:'skill-transition',wholeActionComplete:false,versions:{rulesVersion:ruleContext?.rulesVersion,dataVersion:DATA_VERSION,platform:ruleContext?.platform,skillModel:SKILL_MODEL_VERSION,damageModel:DAMAGE_MODEL_VERSION},combatState:clone(combatState),trace:[],pendingEvents:[],issues:[],evidence:clone(sourceEvidence)};
 try{
  const s=clone(combatState),c=ruleContext;contextCheck(s,c);matchCheck(s,match);
  const h=historyFor(s);
  const suppress=kind=>{
   if(h.shapeCarry!==null)fail('shape-no-skill-consumption-unresolved','skillHistory.values.shapeCarry');
   if(h.pendingChance!==null)fail('chance-consumption-unresolved','skillHistory.values.pendingChance','No-skill next-match consumption remains unresolved.');
   result.status='complete';result.contribution='no-active-skill';result.combatState=s;
   result.trace.push({kind:'skill-suppressed',iconKind:kind,source:'AGM75-78',historyPreserved:true,observed:false});
   result.pendingEvents.push({kind:kind==='coin'?'coin-match-required':'mega-match-required',scope:kind==='coin'?'coin-transition':'mega-transition',reason:'No skill contribution; damage/erase/gauge must be resolved by the corresponding transition.'});
   return result;
  };
  if(match.icon.kind==='coin'){if(h.comboModifiers.length)comboDamageMultiplier(s,'Normal',c);return suppress('coin');}
  const member=memberFor(s,match.icon.pokemonId),cur=currentType(s,member);
  if(match.mega!==cur.evolved)fail('mega-match-state-mismatch','match.mega');
  if(cur.evolved){comboDamageMultiplier(s,cur.type,c);return suppress('mega');}
  const id=member.activeSkill?.id,sl=member.activeSkill?.sl;
  if(!member.reference.skills.includes(id)||!integer(sl,1,5))fail('member-skill-required','team.activeSkill');
  result.ruleId=id;const record=getRule(id,c.platform,c.rulesVersion);
  const playerModel=c.playerSkillModel===PLAYER_SKILL_MODEL&&record.kind==='skill'?playerModels[id]:undefined;
  if(!playerModel&&(record.kind!=='skill'||!families.has(id)||(statuses[id]?.playerModel&&c.playerSkillModel!==PLAYER_SKILL_MODEL))){const gap=genuineGaps[id];fail('skill-transition-unresolved','team.activeSkill',gap?`${id}: ${gap.code}: ${gap.detail}`:id==='Good Luck'?'Good Luck: explicitly outside action item-drop outputs; exclusion belongs to engine coverage, not a fabricated combat contribution.':`${id}: unknown exact skill transition.`);}
  result.evidence.push(...clone(record.evidence));result.sourceConflicts=clone(record.conflicts);
  const ap=attackPower({basePower:member.reference.bp,level:member.level,levelCap:member.reference.levelCap,rmlCap:member.reference.rmlCap,rml:member.rml});
  const enemy=tagged(s.battle?.opponentType,'battle.opponentType',x=>TYPES.includes(x)),typeFactor=typeMultiplier(cur.type,enemy);
  statusFactor(s,cur.type);comboDamageMultiplier(s,cur.type,c);const hpState=hpCheck(s);
  if(statuses[id]?.applicationModel&&c.statusApplicationModel!==statuses[id].applicationModel)fail('status-application-model-required','ruleContext.statusApplicationModel');
  if(id==='Transform')otherTransformSupports(s,match);
  if(shapeSpecs[id]&&(c.shapeModel!==(registered ? REGISTERED_SHAPE_MODEL : 'agm-static-two-line-v1')||typeof s.combat.chainId!=='string'||!s.combat.chainId.trim()))fail('shape-model-required','ruleContext.shapeModel');
  if(comboSpecs[id]&&(typeof s.combat.chainId!=='string'||!s.combat.chainId.trim()))fail('combo-chain-required','combat.chainId');
  // Claude 2026-10-30: with no disruption counters known, these skills are ineligible (see eligibility); skip their context.
  const noCounters=s.battle.disruptionState?.state==='known'&&Array.isArray(s.battle.disruptionState.counters)&&!s.battle.disruptionState.counters.length;
  const disruption=(delaySpecs[id]||resetSpecs.includes(id)||id==='Goad')&&!noCounters?disruptionCounter(s,id):null;
  if(id==='Goad'&&!noCounters){const program=s.continuation.disruptions?.program;if(s.continuation.disruptions?.kind!=='program'||!object(program)||typeof program.id!=='string'||!program.id.trim()||Object.keys(program).length<2||hasUnknown(program)||disruption.context.programId!==program.id)fail('disruption-program-required','continuation.disruptions');}
  if(comboSpecs[id]?.variant&&c.comboVariantModel!=='attributed-initial-sl-later-base-v1')fail('combo-variant-model-required','ruleContext.comboVariantModel');
  if(chanceSpecs[id]&&!playerModel){const ctx=s.combat.chanceContext;if(!object(ctx)||typeof ctx.recipientEventId!=='string'||!ctx.recipientEventId.trim()||ctx.model!==chanceSpecs[id].model)fail('chance-recipient-event-required','combat.chanceContext');if(h.pendingChance!==null)fail('chance-stacking-unresolved','skillHistory.values.pendingChance');}
  const count=additiveSpecs[id]?additiveCount(s,match,id,c):null;
  const list=boardEffects[id]?targets(s,match,id):[];
  const rejection=playerModel?playerEligibility(s,match,record,id,c,playerModel):eligibility(s,match,record,id,list,c,registered);
  const rateBefore=record.parameters.activation.bySL[sl-1][rateIndex(match,c)]/100;
  const rateAfter=h.pendingChance?.sourceSkill==='Super Cheer'&&rateBefore>0?1:Math.min(1,rateBefore+(h.pendingChance?.percentagePoints??0)/100);
  const effectiveRate=rejection?0:rateAfter;
  let d=null;const activated=!rejection&&(rateAfter===1||(rateAfter>0&&(d=draw(rng))<rateAfter));
  result.activation={eligible:rejection===null,rejection,rateBefore,rateAfter,effectiveRate,draw:d,activated};
  result.trace.push({kind:'activation',ruleId:id,...result.activation});
  if(s.combat.comboIndex!==1&&h.pendingChance!==null)fail('chance-window-unresolved','skillHistory.values.pendingChance');
  if(h.pendingChance!==null&&(rejection!==null||typeof h.pendingChance.recipientEventId!=='string'||h.pendingChance.recipientEventId!==s.combat.matchEventId))fail(rejection!==null?'chance-consumption-unresolved':'chance-recipient-event-unresolved','skillHistory.values.pendingChance');
  if(h.pendingChance!==null){result.trace.push({kind:'chance-consumed',modifier:clone(h.pendingChance),event:'next-match'});h.pendingChance=null;}
  let streak=0;
  if(activated){streak=h.lastSkillId===id?h.successfulStreak+1:1;if(!integer(streak,1))fail('skill-history-overflow','skillHistory.values.successfulStreak');h.lastSkillId=id;h.successfulStreak=streak;}
  else if(s.combat.comboIndex===1&&h.successfulStreak>0){
   if(h.lastSkillId!==id)fail('history-reset-unresolved','skillHistory.values','Failed/ineligible different-skill reset lacks selected evidence.');
   if(id!=='Non Stop+'&&!streakSpecs[id])fail('history-reset-unresolved','skillHistory.values');h.lastSkillId=null;h.successfulStreak=0;
  }
  if(activated&&shapeSpecs[id]){
   if(h.shapeCarry!==null||h.comboModifiers.length)fail('combo-stacking-unresolved','skillHistory.values');
   h.shapeCarry={sourceSkillId:id,factor:shapeSpecs[id].factors[0],targetComboIndex:2,chainId:s.combat.chainId,modelVersion:SKILL_MODEL_VERSION,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION};
   result.trace.push({kind:'shape-carry-installed',carry:clone(h.shapeCarry),phase:'before-main-score'});
  }
  if(activated&&comboSpecs[id]){
   if(h.comboModifiers.length)fail('combo-stacking-unresolved','skillHistory.values.comboModifiers');
   h.comboModifiers.push({sourceSkillId:id,sl,factor:comboInitialFactor(id,sl,c),types:comboTypes(s,id),...(comboSpecs[id].variant?{laterFactor:comboSpecs[id].laterFactor,variantModel:c.comboVariantModel}:{}),chainId:s.combat.chainId,lifetime:'chain-end',installedAtCombo:1,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,modelVersion:SKILL_MODEL_VERSION});
   result.trace.push({kind:'combo-modifier-installed',modifier:clone(h.comboModifiers[0]),phase:'before-main-score'});
  }
  if(h.comboModifiers.length)result.pendingEvents.push({kind:'combo-modifier-clear-required',scope:'engine',chainId:s.combat.chainId,phase:'chain-end',lifetime:'chain-end'});
  let factor=activated&&shapeSpecs[id]?shapeSpecs[id].factors[sl-1]:1;if(activated&&(ordinary.includes(id)||conditions[id]||boardEffects[id]?.damage||statuses[id]?.damage||(delaySpecs[id]&&record.parameters.effect?.unit==='damage-factor')))factor=record.parameters.effect.bySL[sl-1];
  if(activated&&streakSpecs[id]){const spec=streakSpecs[id],capIndex=Math.ceil(Math.log(spec.cap)/Math.log(spec.base));factor=Math.min(spec.cap,Math.pow(spec.base,Math.min(streak,capIndex)))*spec.slFactors[sl-1];}
  if(activated&&playerModel==='random-factor'){const d2=draw(rng),bonus=Number(record.parameters.sourceScalar.bySL[sl-1]);factor=(1/3+d2*(3-1/3))*bonus;result.trace.push({kind:'player-model-factor',ruleId:id,model:PLAYER_SKILL_MODEL,draw:d2,factor});}
  if(activated&&playerModel==='type-gated-effective')factor=Number(record.parameters.sourceScalar.bySL[sl-1]);
  if(activated&&id==='Non Stop+')factor=record.parameters.levelBonus.bySL[sl-1]*record.parameters.streakFactor.values[Math.min(streak,4)-1];
  if(activated&&statuses[id]){
   const spec=statuses[id];s.battle.status={kind:spec.kind,duration:known(spec.duration)};
   result.trace.push({kind:'status-applied',ruleId:id,status:clone(s.battle.status),phase:'before-main-score'});
   result.pendingEvents.push({kind:'status-clock-required',scope:'timeline',status:spec.kind,applicationDuration:spec.duration,...(spec.noteDuration===undefined?{}:{reportedNoteDuration:spec.noteDuration,applicationModel:spec.applicationModel}),phase:'same-action-after-first-combo',unresolved:'decrement/evolution-stall applicability must be joined by timeline'});
  }
  if(activated&&boardEffects[id]){
   const spec=boardEffects[id],picked=spec.kind==='priority'?prioritySelected(s,list,spec.cap,c,rng,result.trace):select(list,spec.cap,c,rng,result.trace);
   let replacementIcon=null;if(id==='Transform'){const choices=otherTransformSupports(s,match);if(choices.length>1&&c.selectionModel!=='uniform-without-replacement-v1')fail('selection-model-required','ruleContext.selectionModel');const d=choices.length>1?draw(rng):null;const chosen=choices[d===null?0:Math.floor(d*choices.length)];replacementIcon={kind:'pokemon',pokemonId:chosen.pokemonId};result.trace.push({kind:'replacement-species-selection',draw:d,choices:choices.map(x=>x.pokemonId),selected:chosen.pokemonId});}
   if(spec.kind==='replace')for(const index of picked){
    const old=clone(s.board[index]);const replacementKind=spec.replacementKind??(id==='Blockify'?'block':'pokemon');s.board[index].icon=replacementIcon??(replacementKind==='pokemon'?clone(match.icon):{kind:replacementKind});
    // Legacy replacement preserves position state/layers; old icon's metal variant is replaced.
    s.board[index].state={...s.board[index].state};delete s.board[index].state.legacyMetal;
    if(s.board[index].icon.kind==='block')s.board[index].state.legacyMetal='METAL';
    result.trace.push({kind:'replace',ruleId:id,index,before:old,after:clone(s.board[index]),phase:'before-main-score',claimsInvalidated:true});
   }else if(spec.kind==='priority'){for(const [kind,indices] of [['force-erase',picked.filter(i=>['rock','block','coin'].includes(s.board[i].icon.kind))],['uncloud',picked.filter(i=>!['rock','block','coin'].includes(s.board[i].icon.kind)&&s.board[i].cloud)],['unfreeze',picked.filter(i=>!['rock','block','coin'].includes(s.board[i].icon.kind)&&!s.board[i].cloud&&s.board[i].frozen)]])if(indices.length)result.pendingEvents.push({kind,indices,phase:'before-main-score',scope:'board-event',ruleId:id});}
   else result.pendingEvents.push({kind:spec.kind,indices:picked,phase:spec.phase??'after-main-score',scope:'board-event',ruleId:id,selectionModel:list.length>picked.length?c.selectionModel:'all-eligible-targets'});
  }
  if(activated&&chanceSpecs[id]){
   h.pendingChance={sourceSkill:id,percentagePoints:chanceSpecs[id].points,consume:'next-match',recipientEventId:s.combat.chanceContext.recipientEventId,model:chanceSpecs[id].model,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,modelVersion:SKILL_MODEL_VERSION};
   result.trace.push({kind:'chance-installed',modifier:clone(h.pendingChance),phase:'before-main-score'});
   result.pendingEvents.push({kind:'chance-consumption-required',ruleId:id,scope:'engine',recipientEventId:s.combat.chanceContext.recipientEventId,phase:'declared-next-recipient',unknownEdges:['hard-ineligible','no-skill','later-combo','stacking']});
  }
  if(activated&&disruption){
   const counter=disruption.counter,event={kind:'disruption-intent',ruleId:id,skillId:id,counterId:counter.id,counterKind:counter.kind,capturedPhase:disruption.phase,phase:'task6-source-order-required',scope:'timeline',before:counter.current.value,source:'attributed skill notes; no universal legacy PARALYZE surrogate'};
   if(resetSpecs.includes(id))Object.assign(event,{operation:'reset-to-max',after:counter.max.value});
   else if(id==='Goad')Object.assign(event,{operation:'trigger-program',programId:s.continuation.disruptions.program.id,program:clone(s.continuation.disruptions.program)});
   else Object.assign(event,{operation:'suppress-disruptions',amount:delaySpecs[id],unit:'moves'});
   result.pendingEvents.push(event);
   if(id==='Goad'){result.pendingEvents.push({kind:'main-score-after-disruption-required',scope:'timeline',phase:'after-trigger-program-resolution',match:clone(match)});result.contribution='disruption-program-event-only';result.combatState=s;result.status='complete';return result;}
  }
  if(activated&&gaugeSpecs[id]){
   result.pendingEvents.push({kind:'mega-gauge-increment',amount:gaugeSpecs[id],unit:'icons',phase:'before-main-score',scope:'mega-transition',ruleId:id,megaPokemonId:s.team.members[s.team.mega.slot].pokemonId,megaName:s.team.mega.name,ordinaryMatchedIconsIncluded:false});
   result.pendingEvents.push({kind:'main-score-after-gauge-required',phase:'after-skill-gauge',scope:'mega-transition',match:clone(match),ordinaryMatchedGaugePhase:'after-main-score',reason:'Task5 must resolve threshold/evolution/current type before realized main score.'});
   result.contribution='mega-gauge-event-only';result.combatState=s;result.status='complete';return result;
  }
  if(gaugeSpecs[id]&&s.team.mega!==null)result.pendingEvents.push({kind:'ordinary-matched-gauge-required',phase:'after-main-score',scope:'mega-transition',match:clone(match),skillBonus:0});
  const normal=basicDamage({ap,typeFactor:activated&&playerModel==='type-gated-effective'?2:typeFactor,length:match.length,comboIndex:s.combat.comboIndex,statusFactor:statusFactor(s,cur.type),skillFactor:factor,comboFactor:comboDamageMultiplier(s,cur.type,c),attackPowerUp:s.rules.items.includes('attack-power-up')});
  const bonus=activated&&additiveSpecs[id]?count*record.parameters.effect.bySL[sl-1]*(additiveSpecs[id].typeEffective?typeFactor:1)*statusFactor(s,cur.type)*comboDamageMultiplier(s,cur.type,c):0;
  if(!integer(bonus))fail('additive-rounding-unresolved','damage.bonus','Selected source preserves a fractional bonus; integer realized HP rounding needs evidence.');
  const raw=activated&&hp.includes(id)?(hpState.has?Math.floor(hpState.hp*(id==='Absorb'?0.05:0.1)):0):normal+bonus;
  if(h.shapeCarry!==null&&s.combat.comboIndex===2){result.trace.push({kind:'shape-carry-consumed',carry:clone(h.shapeCarry),phase:'after-main-score'});h.shapeCarry=null;}
  const reduction=hpState.has?Math.min(hpState.hp,raw):na(),ko=hpState.has?hpState.hp-reduction===0:na();
  if(hpState.has)s.battle.remainingHP=known(hpState.hp-reduction);
  result.damage={raw,ordinary:normal,hpReduction:reduction,ko,kind:'realized-branch',ap,typeFactor,skillFactor:factor,...(count===null?{}:{count,bonus,bonusAttackPowerUp:false,countModel:c.countModel})};
  result.trace.push({kind:'damage',ruleId:id,...clone(result.damage),phase:'main-score'});
  result.pendingEvents.unshift({kind:'ordinary-erase',indices:[...match.indices],phase:'main-score-scheduling',timing:'legacy-erasure-delay-required',scope:'board-event',reason:'main-match-erasure-not-executed'});
  result.pendingEvents.sort((a,b)=>({'before-main-score':0,'main-score-scheduling':1,'after-main-score':2}[a.phase]??3)-({'before-main-score':0,'main-score-scheduling':1,'after-main-score':2}[b.phase]??3));
  result.combatState=s;result.status='complete';return result;
 }catch(e){
  result.issues.push({code:e.code??'skill-input-unresolved',path:e.path??'',message:e.message});result.reason=result.issues[0].code;
  result.pendingEvents=[];delete result.damage;result.combatState=clone(combatState);return result;
 }
}

/** Separate registered entry: claims, not rediscovered visual lines, establish shape.
 * Only the main's arithmetic flags are projected. Registry and physical board are
 * preserved. Static resolveSkill and its selected descriptive geometry stay v1.
 * This validates a source receipt, not arbitrary callers' truth/authenticity.
 */
export function resolveRegisteredShape(state,match,context,binding,rng){
 try {
  contextCheck(state,context);validateRegistries(state);
  if(context.shapeModel!==REGISTERED_SHAPE_MODEL||binding?.model!==REGISTERED_SHAPE_MODEL||
   !shapeSpecs[memberFor(state,match.icon?.pokemonId).activeSkill.id]||match.mega)
   fail('registered-shape-model-required');
  const origin=binding.origin;
  const checkRow=row=>{
   if(!object(row)||row.model!==TIMELINE_MODEL_VERSION||row.inputRevision!==state.revision||
    row.chainId!==state.combat.chainId||!equal(row.indices,row.match?.indices))fail('registered-shape-stale');
   const view=clone(state);
   for(const i of row.indices){view.board[i].state.active=false;view.board[i].state.claimed=false;}
   matchCheck(view,row.match);
  };
  validateSourceActivationBinding(state,match,origin);
  checkRow(origin);
  if(origin.id!==state.combat.matchEventId||!equal(origin.match.indices,match.indices)||
   !equal(origin.match.icon,match.icon)||origin.match.orientation!==match.orientation||
   state.combat.claims.some(c=>c.id===origin.id))fail('registered-shape-origin-invalid');
  for(const row of state.combat.claims)checkRow(row);
  const view=clone(state);
  for(const i of match.indices){
   for(const owner of state.combat.activeEffects.filter(o=>o.indices.includes(i))){
    const op=owner.operation;
    if(owner.kind!=='erase'||op?.kind!=='owned-erase'||op.ownerId!==owner.id||op.role!=='main'||op.force!==false||
     op.inputRevision!==state.revision||!equal(op.indices,owner.indices)||!op.retained?.includes(i)||
     !binding.pendingOperations?.some(e=>equal(e,op)))fail('registered-shape-owner-unresolved');
   }
   view.board[i].state.active=false;view.board[i].state.claimed=false;
  }
  const partners=state.combat.claims.filter(c=>c.indices.some(i=>match.indices.includes(i)));
  // Native getClaimsFor chooses the first claim. Multiple same-cell alternatives
  // have no admitted order in this typed adapter, so cannot grant eligibility.
  for(const i of match.indices)if(partners.filter(c=>c.indices.includes(i)).length>1)fail('registered-shape-claim-order-unresolved');
  const q=resolveSkillCore(view,match,context,rng,partners.map(c=>c.match));
  if(q.status!=='complete'){q.combatState=clone(state);return q;}
  if(!equal(q.combatState.board,view.board)||!equal(q.combatState.combat,state.combat))fail('registered-shape-projection-mutated');
  q.combatState.board=clone(state.board);
  q.versions.registeredShapeModel=REGISTERED_SHAPE_MODEL;
  q.evidence.push(clone(REGISTERED_SHAPE_EVIDENCE));
  q.trace.unshift({kind:'registered-shape-claims',model:REGISTERED_SHAPE_MODEL,evidence:clone(REGISTERED_SHAPE_EVIDENCE),inputRevision:state.revision,
   chainId:state.combat.chainId,sourceEventId:origin.id,origin:clone(origin),claims:clone(partners),
   geometry:'selected descriptive L/T endpoints; source Cross Mobile/3DS split',observed:false});
  return q;
 } catch(e) {
  return {status:'incomplete',scope:'skill-transition',wholeActionComplete:false,inputRevision:state?.revision,
   combatState:clone(state),trace:[],pendingEvents:[],issues:[{code:e.code??'registered-shape-invalid',path:e.path??'',message:e.message}],reason:e.code??'registered-shape-invalid'};
 }
}

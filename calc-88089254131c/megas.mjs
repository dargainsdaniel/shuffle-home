import {fastClone} from './fastclone.mjs';
/** Conditional Mega kernels. Complete means one named local transition only.
 * combat.claims/activeEffects are explicit owner registries, with chainId and
 * matchEventId bound continuations. Legacy frames are never tap milliseconds.
 * No storage, full-action scheduler, default probabilities or game parity. */
import {RULES_VERSION,DATA_VERSION,listRules,getRule} from './rules/platforms.mjs';
import {assertBoard,assertKnownState,phaseOf,iconKey} from './matches.mjs';
import {attackPower,typeMultiplier,basicDamage,comboDamageMultiplier,SKILL_MODEL_VERSION,DAMAGE_MODEL_VERSION} from './skills.mjs';
import {selectTemporalPolicy,validateIntervals,TAP_PROFILE} from './temporal-policy.mjs';
import {TIMELINE_MODEL_VERSION} from './timeline.mjs';
export const MEGA_MODEL_VERSION='shuffle-calc-mega-source-model-2026-10-16-v2';
const clone=v=>fastClone(v),object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),int=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const dense=a=>Array.isArray(a)&&Array.from({length:a.length},(_,i)=>Object.hasOwn(a,i)).every(Boolean),text=v=>typeof v==='string'&&v.trim().length>0;
function fail(code,path,message=code){throw Object.assign(new RangeError(message),{code,path});}
function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
const familyVariants={
 'horizontal-from-match':['Venusaur','Kangaskhan','Gardevoir'],'vertical-from-match':['Lopunny','Lucario','Abomasnow'],'radius-two':['Blastoise','Altaria'],'radius-one':['Audino'],
 'random-vertical-lightning':['Ampharos','Gyarados'],'random-horizontal-lightning':['Latias'],'zigzag-horizontal':['Scizor','Latios'],'zigzag-vertical':['Manectric','Gallade','Charizard Y (Shiny)'],
 'self-erasure':['Gengar','Gyarados (Shiny)','Mewtwo X (Shiny)'],'grow-above':['Slowbro','Sharpedo'],'grow-left':['Heracross'],
 'replace-same-type':['Mewtwo X','Sceptile','Blaziken','Swampert','Gengar (Spooky)','Sableye (Spooky)'],'erase-same-type':['Mewtwo Y','Banette','Salamence','Audino (Winking)','Metagross (Shiny)'],'erase-other-type':['Rayquaza'],
 'erase-rock-block-coin':['Alakazam','Aerodactyl','Diancie (Shiny)'],'erase-blocks':['Steelix','Glalie (Winking)'],'erase-barrier-icons':['Houndoom','Diancie','Tyranitar (Shiny)'],
 'diagonal-upper-right-to-lower-left':['Mawile','Absol'],'diagonal-upper-left-to-lower-right':['Garchomp'],'fixed-X':['Charizard X','Metagross'],'fixed-Y':['Charizard Y','Mewtwo Y (Shiny)'],'fixed-O':['Sableye','Gardevoir (Shiny)'],'fixed-V':['Glalie'],'fixed-horizontal-V':['Pidgeot'],'fixed-center':['Medicham','Gengar (Shiny)'],
 'tap-3x3-one':['Beedrill'],'tap-plus-two':['Pinsir','Camerupt','Rayquaza (Shiny)','Charizard X (Shiny)'],'tap-plus-three':['Tyranitar','Aggron']};
const familyByName=new Map(Object.entries(familyVariants).flatMap(([f,names])=>names.map(n=>['Mega '+n,f])));
const fixedPlans={'fixed-X':[[14,15,20,21],[7,10,25,28],[0,5,30,35]],'fixed-Y':[[0,5],[7,10],[14,15],[20,21],[26,27],[32,33]],'fixed-O':[[2,3],[10,17],[23,28],[33,32],[25,18],[12,7]],'fixed-center':[[14,15,20,21],[8,16,27,19],[9,22,26,13]],'diagonal-upper-right-to-lower-left':[[5],[10,2,23],[15,7,28],[20,12,33],[25],[30]],'diagonal-upper-left-to-lower-right':[[0],[7,3,18],[14,10,25],[21,17,32],[28],[35]]};
const tapMax=f=>f==='tap-3x3-one'?1:f==='tap-plus-two'?2:f==='tap-plus-three'?3:0;
export const tapAllowance=name=>tapMax(familyByName.get(name));
const delays=f=>['horizontal-from-match','vertical-from-match'].includes(f)?8:f==='fixed-X'?9:['self-erasure','grow-above','grow-left','replace-same-type','erase-same-type','erase-other-type','erase-rock-block-coin','erase-blocks','erase-barrier-icons'].includes(f)?20:10;
const limits=f=>(['horizontal-from-match','vertical-from-match'].includes(f)||f.startsWith('radius-'))?30:f==='self-erasure'?36:['grow-above','grow-left'].includes(f)?18:f==='replace-same-type'?33:f.startsWith('erase-')?10:12;
const replacement=f=>['grow-above','grow-left','replace-same-type'].includes(f),randomGeometry=f=>f.includes('lightning')||f.startsWith('zigzag-');
const sourceEvidence=[{kind:'legacy-source-assertion',source:'Effect.java',sha256:'9a0490a6ac09955c63105b4b6e109931a12d6f8e4e563ee931a79a1a14b7c37f',lines:'4052-6559;6756-6911;6960-7124;7293-7309',observed:false},{kind:'legacy-source-assertion',source:'SimulationTask.java',sha256:'39fb4ea130eb2e52f744cbc972dd531b08e54117d441854554d887f0a4098154',lines:'792-835;1019-1047;1129-1173;1199-1269',observed:false}];
function sourceConflicts(record,f){const out=clone(record.conflicts);if(record.id==='Mega Altaria')out.push({code:'altaria-msu-cap-conflict',catalog:10,legacy:6,selected:'catalog',source:'pokemon.csv1056;effects.txt199-200'});if(record.id.includes('Charizard')&&record.id.includes('Shiny'))out.push({code:'shiny-charizard-type-conflict',selected:'catalog',legacyType:record.legacy.type,catalogType:record.type});if(['Mega Latias','Mega Latios'].includes(record.id))out.push({code:'comma-mega-parser-conflict',raw:record.legacy.megaEffectToken,selected:record.id==='Mega Latias'?'LATIAS':'LATIOS',qualification:'Explicit enum reconciliation; raw singular parser yields NONE, not supported no-op.'});if(f.startsWith('radius-'))out.push({code:'radius-origin-expansion-qualification',selected:'legacy-mincol-expansion-v1',source:'Effect.java6858-6911',detail:'Same-species extension intentional in comments; minCol/maxCol may yield same eligible output for active main. No proven gameplay defect.'});if(f==='zigzag-vertical')out.push({code:'air-selector-conflict',selected:'legacy-air-selector-v1',source:'Effect.java5738-5740;6501-6502'});if(!replacement(f)&&!f.startsWith('erase-')&&!tapMax(f))out.push({code:'bonus-one-sixth-vs-point-two',selected:0.2,source:'Executing method versus prose'});return out;}
function requirements(f){return ['Exact parent/variant/MSU/base-and-evolved type; separate stone/gauge/evolution','Explicit coherent claims/activeEffects; version/chain/event-bound continuation',...(tapMax(f)?['Tap window/clock/ordered gravity/layers/repeat/closure remain unresolved']:[]),...(randomGeometry(f)?['Declared conditional legacy integer-draw geometry law; no gameplay probability certification']:[]),...(['replace-same-type','erase-same-type','erase-other-type'].includes(f)?['Singleton or named conditional species/position distribution, including absent eligible MEWTWO supports']:[]),'Task6 consumes erasures/repeats/gravity/skyfall/status/disruptions/chain cleanup and re-recognizes claims'];}
const records=listRules('mega','Mobile',RULES_VERSION);
export const MEGA_DISPOSITIONS=freeze(records.map(r=>({ruleId:r.id,family:familyByName.get(r.id),status:tapMax(familyByName.get(r.id))?'geometry-only-temporal-gap':'conditional-local-kernel',requirements:requirements(familyByName.get(r.id)),sourceConflicts:sourceConflicts(r,familyByName.get(r.id)),observedGameParity:false})));
const handlers=new Map(Object.entries(familyVariants).map(([family])=>[family,(s,e,c,rng,result,selected)=>persistent(s,e,c,rng,result,selected,family)]));
export const MEGA_CAPABILITIES=freeze(records.flatMap(r=>['Mobile','3DS'].map(platform=>({ruleId:r.id,platform,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,modelVersion:MEGA_MODEL_VERSION,family:familyByName.get(r.id),handler:resolveMega,evidence:clone(r.evidence),sourceConflicts:sourceConflicts(r,familyByName.get(r.id)),requirements:requirements(familyByName.get(r.id)),observedGameParity:false,caseReceipts:[{kind:'conditional-source-tests',caseIds:[`variant ${r.id} exact source gauge and independent handler join`]}]}))));
function context(s,c){if(s?.schemaVersion!==1||!object(c)||c.rulesVersion!==RULES_VERSION||c.dataVersion!==DATA_VERSION||c.megaModel!==MEGA_MODEL_VERSION||c.skillModel!==SKILL_MODEL_VERSION||c.damageModel!==DAMAGE_MODEL_VERSION||!['Mobile','3DS'].includes(c.platform)||s.rules?.platform!==c.platform||s.rules?.rulesVersion!==RULES_VERSION||s.provenance?.dataVersion!==DATA_VERSION||!['moves','timed'].includes(s.rules?.mode))fail('mega-context-unresolved','ruleContext');if(!Array.isArray(s.rules.items)||s.rules.items.some(x=>x!=='attack-power-up')||new Set(s.rules.items).size!==s.rules.items.length)fail('item-effect-unresolved','rules.items');}
function validType(t,path){try{typeMultiplier(t,'Normal');}catch{fail(path.includes('parent')?'mega-parent-type-required':'mega-type-required',path);}return t;}
function selectedMega(s,c){const m=s.team?.mega;if(!object(m)||!int(m.slot,0,3)||!text(m.name)||!familyByName.has(m.name))fail('mega-selection-required','team.mega');const record=getRule(m.name,c.platform,c.rulesVersion),parent=s.team?.members?.[m.slot];if(!object(parent)||!text(parent.pokemonId)||!object(parent.reference)||parent.reference.id!==parent.pokemonId)fail('mega-parent-type-required','team.mega.parent');const base=validType(parent.type,'team.mega.parent.type');if(parent.reference.type!==base||m.preEvolutionType!==base)fail('mega-parent-type-required','team.mega.parent.type');const ref=parent.reference.megas?.find(x=>x.name===m.name),type=validType(m.type,'team.mega.type');if(!object(ref)||!object(m.reference)||ref.type!==type||m.reference.name!==m.name||m.reference.type!==type||ref.msuCap!==record.parameters.msuCap.value||m.reference.msuCap!==ref.msuCap||type!==record.type)fail('mega-type-required','team.mega.reference');if(!int(m.msu,0,ref.msuCap))fail('mega-msu-required','team.mega.msu');if(parent.msuByMega?.[m.name]!==m.msu)fail('mega-msu-mismatch','team.members.msuByMega');const b=s.battle?.mega;if(b?.state!=='known'||typeof b.evolved!=='boolean')fail('mega-state-required','battle.mega');if(b.stone?.state!=='known'||typeof b.stone.value!=='boolean')fail('mega-stone-required','battle.mega.stone');const threshold=record.parameters.icons.value-m.msu;if(b.gauge?.state!=='known'||!int(b.gauge.value,0,threshold))fail('mega-gauge-required','battle.mega.gauge');if(b.evolved!==(b.stone.value&&b.gauge.value>=threshold))fail('mega-evolution-incompatible','battle.mega.evolved');if(m.name==='Mega Altaria'&&c.megaConflictModel!=='catalog-types-legacy-effects-v1')fail('altaria-cap-model-required','ruleContext.megaConflictModel');if(m.name.includes('Charizard')&&m.name.includes('Shiny')&&c.megaConflictModel!=='catalog-types-legacy-effects-v1')fail('shiny-charizard-type-model-required','ruleContext.megaConflictModel');return {selection:m,parent,record,base,type,threshold,battle:b,family:familyByName.get(m.name)};}
export function megaThreshold(s,c){context(s,c);return selectedMega(s,c).threshold;}
function identity(s){if(!text(s.combat?.chainId)||!text(s.combat?.matchEventId)||s.combat.phase!=='match-resolution'||!int(s.combat.comboIndex,1))fail('mega-event-identity-required','combat');return {chainId:s.combat.chainId,eventId:s.combat.matchEventId,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,modelVersion:MEGA_MODEL_VERSION};}
function bind(s,x){for(const [k,v] of Object.entries(identity(s)))if(x?.[k]!==v)fail('mega-continuation-stale',`event.${k}`);}
function indices(a,path){if(!dense(a)||!a.length||a.some(i=>!int(i,0,35))||new Set(a).size!==a.length)fail('mega-indices-required',path);return a;}
function registries(s,knownState=true){assertBoard(s.board);if(knownState)assertKnownState(s.board);for(const kind of ['claims','activeEffects']){if(!dense(s.combat?.[kind]))fail('mega-registrations-required',`combat.${kind}`);const ids=new Set();for(const row of s.combat[kind]){if(!object(row)||!text(row.id)||ids.has(row.id)||(kind==='activeEffects'&&!['match','mega','erase','thaw'].includes(row.kind)))fail('mega-registration-invalid',`combat.${kind}`);ids.add(row.id);indices(row.indices,`combat.${kind}.indices`);}}for(let i=0;i<36;i++)for(const [flag,kind] of [['active','activeEffects'],['claimed','claims']])if(Object.hasOwn(s.board[i].state,flag)&&s.board[i].state[flag]!==s.combat[kind].some(r=>r.indices.includes(i)))fail('mega-registration-projection-conflict',`board.${i}.state.${flag}`);}
function project(s){for(let i=0;i<36;i++){s.board[i].state.active=s.combat.activeEffects.some(x=>x.indices.includes(i));s.board[i].state.claimed=s.combat.claims.some(x=>x.indices.includes(i));}}
const active=(s,i)=>s.combat.activeEffects.filter(x=>x.indices.includes(i));
function removeClaims(s,at,result){const removed=s.combat.claims.filter(x=>x.indices.some(i=>at.includes(i)));s.combat.claims=s.combat.claims.filter(x=>!removed.includes(x));for(const q of removed)result.trace.push({kind:'mega-claim-invalidated',claim:clone(q),wholeClaim:true});project(s);}
function removeOwn(s,id){const row=s.combat.activeEffects.find(x=>x.id===id);if(!row)fail('mega-owner-registration-required','combat.activeEffects');s.combat.activeEffects=s.combat.activeEffects.filter(x=>x!==row);project(s);return row;}
function register(s,row){if(s.combat.activeEffects.some(x=>x.id===row.id))fail('mega-owner-registration-conflict','combat.activeEffects');s.combat.activeEffects.push(row);project(s);}
function checkMatch(s,m,selected,{historical=false}={}){assertBoard(s.board);assertKnownState(s.board);if(!object(m)||m.icon?.kind!=='pokemon'||!text(m.icon.pokemonId)||!int(m.length,3,6)||!['horizontal','vertical'].includes(m.orientation))fail('mega-match-required','event.match');indices(m.indices,'event.match.indices');if(m.indices.length!==m.length)fail('mega-match-required','event.match.length');const step=m.orientation==='horizontal'?1:6,first=m.indices[0];for(let j=0;j<m.length;j++){const i=m.indices[j];if(i!==first+j*step||(step===1&&Math.floor(i/6)!==Math.floor(first/6)))fail('mega-match-required','event.match.indices');if(!historical&&iconKey(s.board[i].icon)!==iconKey(m.icon))fail('mega-match-state-stale','event.match.indices');}if(m.start?.row!==Math.floor(first/6)||m.start?.column!==first%6)fail('mega-match-required','event.match.start');if(!historical)for(const i of m.indices)if(!['normal','highlighted'].includes(phaseOf(s.board[i],i))||s.board[i].state.falling)fail('mega-match-state-unresolved',`board.${i}`);}
function gauge(s,sel,n,result,phase){if(!int(n))fail('mega-gauge-amount-required','event.amount');const before=sel.battle.gauge.value,was=sel.battle.evolved;if(sel.battle.stone.value){sel.battle.gauge.value=Math.min(sel.threshold,before+n);sel.battle.evolved=sel.battle.gauge.value>=sel.threshold;}result.trace.push({kind:'mega-gauge',phase,amount:sel.battle.stone.value?n:0,before,after:sel.battle.gauge.value,typeBefore:was?sel.type:sel.base,typeAfter:sel.battle.evolved?sel.type:sel.base});if(!was&&sel.battle.evolved)result.pendingEvents.push({kind:'mega-evolution-clock-required',scope:'timeline',...identity(s),reason:'First-player-match status/disruption stall and timed/indirect applicability require Task6.'});}
function member(s,id){const all=[...(s.team.members??[]).filter(object),...(s.team.defaultSupports??[]).map(x=>x.member),...(s.team.nonSupports??[])];if(s.team.fifthSupport?.state==='known')all.push(s.team.fifthSupport.value);else if(s.team.fifthSupport?.state!=='not-applicable')fail('mega-support-roles-required','team.fifthSupport');const rows=all.filter(x=>x?.pokemonId===id);if(!rows.length||rows.some(x=>JSON.stringify(x)!==JSON.stringify(rows[0])))fail('mega-target-member-required','team');const m=rows[0];if(!object(m.reference)||m.reference.id!==id||m.type!==m.reference.type)fail('mega-target-type-required','team');validType(m.type,'team.target.type');return m;}
const currentType=(s,m,sel)=>m.pokemonId===sel.parent.pokemonId&&sel.battle.evolved?sel.type:m.type;
function history(s,persistent=false){const h=s.skillHistory;if(h?.state!=='known'||!object(h.values)||!Object.hasOwn(h.values,'pendingChance')||!Object.hasOwn(h.values,'shapeCarry')||!Array.isArray(h.values.comboModifiers))fail('skill-history-required','skillHistory');if(h.values.pendingChance!==null)fail('chance-consumption-unresolved','skillHistory.values.pendingChance');if(persistent&&h.values.shapeCarry!==null)fail('shape-persistent-mega-unresolved','skillHistory.values.shapeCarry');return h.values;}
function statusFactor(s,type){const rows={none:[1,null],burn:[1.5,'Fire'],sleep:[1.2,'all'],fear:[1.5,'Ghost'],frozen:[1.2,'Ice'],poison:[1.5,'Poison'],paralyze:[1,null],delay:[1,null]},v=s.battle?.status;if(!object(v)||!Object.hasOwn(rows,v.kind)||(v.kind!=='none'&&(v.duration?.state!=='known'||!int(v.duration.value,1))))fail('status-state-required','battle.status');return rows[v.kind][1]==='all'||rows[v.kind][1]===type?rows[v.kind][0]:1;}
function scores(s,m,sel,c,skillFactor=1){const mon=member(s,m.icon.pokemonId),type=currentType(s,mon,sel),ap=attackPower({basePower:mon.reference.bp,level:mon.level,levelCap:mon.reference.levelCap,rmlCap:mon.reference.rmlCap,rml:mon.rml});if(s.battle.opponentType?.state!=='known')fail('type-required','battle.opponentType');const typeFactor=typeMultiplier(type,s.battle.opponentType.value),status=statusFactor(s,type),combo=comboDamageMultiplier(s,type,c);if(typeof skillFactor!=='number'||!Number.isFinite(skillFactor)||skillFactor<0)fail('mega-score-factor-required','event.skillFactor');const apu=s.rules.items.includes('attack-power-up'),main=basicDamage({ap,typeFactor,length:m.length,comboIndex:s.combat.comboIndex,statusFactor:status,skillFactor,comboFactor:combo,attackPowerUp:apu});return {mon,type,ap,typeFactor,status,combo,apu,main};}
function damage(s,main,bonus,result){const raw=main+bonus;if(!int(bonus))fail('mega-bonus-rounding-unresolved','damage.bonus','Legacy NumberSpan preserves fractional bonus; realized HP rounding is not established.');if(!Number.isFinite(raw)||raw<0)fail('mega-damage-overflow','damage');const has=s.battle.hpBar;if(has?.state!=='known'||typeof has.value!=='boolean')fail('hp-state-required','battle.hpBar');const d={main,bonus,raw};if(has.value){if(s.battle.remainingHP?.state!=='known'||!int(s.battle.remainingHP.value))fail('hp-state-required','battle.remainingHP');d.hpReduction=Math.min(raw,s.battle.remainingHP.value);s.battle.remainingHP.value-=d.hpReduction;d.ko=s.battle.remainingHP.value===0;}else if(s.battle.remainingHP?.state!=='not-applicable')fail('hp-state-required','battle.remainingHP');result.damage=d;result.trace.push({kind:'mega-score',bonus,main,raw,order:['bonus','main']});}
function scheduleErase(s,at,role,force,persist,sel,result,owner){if(!at.length)return;indices(at,'erase.indices');removeClaims(s,at,result);let id=`${owner}:erase:${role}:${result.pendingEvents.length}`;
// Claude 2026-10-30: a repeated Mega group (e.g. Mega Venusaur's later rows) can schedule while an earlier
// group's erase from a separate resolve is still pending with the same ordinal; give it a distinct owner id.
for(let n=2;s.combat.activeEffects.some(x=>x.id===id);n++)id=`${owner}:erase:${role}:${result.pendingEvents.length}#${n}`;const retained=at.filter(i=>persist.includes(i)||s.board[i].frozen);for(const i of at)if(s.board[i].frozen){s.board[i].frozen=false;result.trace.push({kind:'mega-thaw',index:i,phase:'erase-init'});}register(s,{id,kind:'erase',indices:[...at],operation:{kind:'mega-erase',scope:'mega-transition',phase:'scheduled-erasure',delay:{value:82,unit:'legacy-frame'},...identity(s),megaName:sel.selection.name,megaPokemonId:sel.parent.pokemonId,force,retained:clone(retained),role,inputRevision:s.revision}});result.pendingEvents.push({kind:'mega-erase',scope:'mega-transition',...identity(s),megaName:sel.selection.name,megaPokemonId:sel.parent.pokemonId,ownerId:id,role,indices:[...at],force,retained,delay:{value:82,unit:'legacy-frame'},phase:'scheduled-erasure',inputRevision:s.revision});}
function ordinary(s,e,c,result,sel){registries(s);identity(s);checkMatch(s,e.match,sel);const m=e.match;const gaugeOnly=['ordinary-matched-gauge','ordinary-matched-gauge-required'].includes(e.kind);if(e.kind==='ordinary-matched-gauge-required'){if(e.scope!=='mega-transition'||e.phase!=='after-main-score'||e.skillBonus!==0)fail('mega-gauge-event-required','event');if(e.sourceCapture)validateCapture(s,e,c,sel);else fail('mega-skill-capture-required','event.sourceCapture');}if(e.kind==='main-score-after-gauge-required')validateDeferred(s,e,c,sel);if(e.kind==='ordinary-matched-gauge'&&e.scoreAlreadyResolved!==true)fail('main-score-before-gauge-required','event.scoreAlreadyResolved');const frozen=m.indices.filter(i=>s.board[i].frozen);if(frozen.length===m.length){for(const i of frozen)s.board[i].frozen=false;removeClaims(s,m.indices,result);result.comboIncrement=0;result.pendingEvents.push({kind:'thaw-delay-required',scope:'timeline',indices:[...frozen],...identity(s),delay:{value:82,unit:'legacy-frame'},additionalDelay:'THAW_DELAY-unresolved'});return;}const n=m.icon.pokemonId===sel.parent.pokemonId?(e.sourceCapture?.ordinaryGaugeIcons??m.length-frozen.length):0;if(!gaugeOnly){history(s);const f=scores(s,m,sel,c,e.kind==='main-score-after-gauge-required'?1:e.skillFactor);result.typeDuringScore=f.type;damage(s,f.main,0,result);result.trace.push({kind:'ordinary-main-score',phase:'before-ordinary-gauge',type:f.type,raw:f.main});}for(const i of frozen)s.board[i].frozen=false;gauge(s,sel,n,result,'after-main-score');result.ordinaryGaugeIncrease=sel.battle.stone.value?n:0;result.comboIncrement=1;if(!gaugeOnly){scheduleErase(s,m.indices,'main',false,frozen,sel,result,'ordinary:'+s.combat.matchEventId);const h=s.skillHistory.values;if(h.shapeCarry!==null&&s.combat.comboIndex===2){result.trace.push({kind:'shape-carry-consumed',carry:clone(h.shapeCarry)});h.shapeCarry=null;}if(h.comboModifiers.length)result.pendingEvents.push({kind:'combo-modifier-clear-required',scope:'engine',phase:'chain-end',chainId:s.combat.chainId});}}
function plansFromMatch(m,vertical){const rr=m.indices.map(i=>Math.floor(i/6)),cc=m.indices.map(i=>i%6),r0=Math.min(...rr),r1=Math.max(...rr),c0=Math.min(...cc),c1=Math.max(...cc),out=[];for(let off=1;off<=5;off++){const p=[];if(vertical){for(const r of [r0-off,r1+off])if(r>=0&&r<6)for(let c=c0;c<=c1;c++)p.push(r*6+c);}else for(const col of [c0-off,c1+off])if(col>=0&&col<6)for(let r=r0;r<=r1;r++)p.push(r*6+col);if(p.length)out.push(p);}return out;}
function radiusPlans(s,m,radius,c){if(c.radiusModel!=='legacy-mincol-expansion-v1')fail('radius-model-required','ruleContext.radiusModel');const rr=m.indices.map(i=>Math.floor(i/6)),cc=m.indices.map(i=>i%6),r0=Math.min(...rr),r1=Math.max(...rr),c0=Math.min(...cc),c1=Math.max(...cc),out=Array.from({length:radius},()=>[]);const expand=(r,col,dr,dc)=>{let layer=1;r+=dr;col+=dc;while(r>=0&&r<6&&col>=0&&col<6&&layer<=radius){const i=r*6+col;out[layer-1].push(i);if(layer>1||iconKey(s.board[i].icon)!==iconKey(m.icon))layer++;r+=dr;col+=dc;}};for(let col=c0;col<=c1;col++){expand(r0,col,-1,0);expand(r1,col,1,0);}for(let r=r0;r<=r1;r++){expand(r,c0,0,-1);expand(r,c0,0,1);}return out;}
function integerDraw(bound,c,rng,result,model){if(c.geometryDistributionModel!==model&&c.speciesDistributionModel!==model&&c.positionDistributionModel!==model)fail('mega-geometry-distribution-required','ruleContext.geometryDistributionModel');const d=typeof rng==='function'?rng():undefined;if(typeof d!=='number'||!Number.isFinite(d)||d<0||d>=1)fail('rng-draw-required','rng');const n=Math.floor(d*bound);result.trace.push({kind:'mega-rng',draw:d,bound,selected:n,model,observed:false});return n;}
function randomPlans(f,c,rng,result){const model='legacy-independent-integer-draws-v1';if(c.geometryDistributionModel!==model)fail('mega-geometry-distribution-required','ruleContext.geometryDistributionModel');const get=n=>integerDraw(n,c,rng,result,model),horizontal=f==='random-horizontal-lightning'||f==='zigzag-horizontal',random=f.includes('lightning');let a,b;const raw=[];if(random){a=get(6);b=get(5);if(b>=a)b++;raw.push([a,b]);const next=x=>x<=0?x+(get(3)===0?1:0):x>=5?x-(get(3)===0?1:0):x+get(3)-1;for(let step=1;step<6;step++){a=next(a);b=next(b);raw.push([a,b]);}}else {a=get(3);b=3+get(3);raw.push([a,b]);if(b>=5)b--;for(let step=1;step<6;step++)raw.push(step%2?[a+1,b+1]:[a,b]);}return raw.map((pair,step)=>pair.map(x=>horizontal?x*6+step:step*6+x));}
function growPlans(s,sel,f){const out=[],same=i=>s.board[i]?.icon.pokemonId===sel.parent.pokemonId;const add=(seed,start,delta)=>{if(active(s,seed).length||active(s,start).length||same(start))return;const p=[];for(let i=start;i>=0&&i<36&&!active(s,i).length&&!same(i);i+=delta){if(delta===-1&&Math.floor(i/6)!==Math.floor(start/6))break;p.push(i);}if(p.length)out.push(p);};if(f==='grow-above'){for(let col=0;col<6;col++)for(let row=1;row<6;row++){const i=row*6+col;if(same(i))add(i,i-6,-6);}}else for(let row=0;row<6;row++)for(let col=1;col<6;col++){const i=row*6+col;if(same(i))add(i,i-1,-1);}return out;}
function speciesOptions(s,sel,f){const out=[],seen=new Set(),same=f!=='erase-other-type';for(let i=0;i<36;i++){const cell=s.board[i];if(cell.icon.kind!=='pokemon'||(same&&active(s,i).length)||cell.icon.pokemonId===sel.parent.pokemonId)continue;const mon=member(s,cell.icon.pokemonId),type=currentType(s,mon,sel);if((same?type===sel.type:type!==sel.type)&&!seen.has(mon.pokemonId)){seen.add(mon.pokemonId);out.push(mon.pokemonId);}}if(sel.record.legacy.megaEffectToken==='MEWTWO'){if(s.team.supportCount?.state!=='known'||![3,4].includes(s.team.supportCount.value))fail('mega-support-roles-required','team.supportCount');for(let slot=0;slot<s.team.supportCount.value;slot++){const m=s.team.members[slot]==='__empty__'?s.team.defaultSupports.find(d=>d.slot===slot)?.member:s.team.members[slot];if(m===undefined)fail('mega-support-roles-required','team.members');if(m===null)fail('mega-support-roles-required','team.members');if(['rock','block','coin'].includes(m.kind)){if(!object(m.state))fail('mega-support-roles-required','team.defaultSupports');continue;}if(m.pokemonId!==sel.parent.pokemonId&&currentType(s,member(s,m.pokemonId),sel)===sel.type&&!seen.has(m.pokemonId)){seen.add(m.pokemonId);out.push(m.pokemonId);}}}return out;}
function chooseSpecies(s,sel,f,c,rng,result){const options=speciesOptions(s,sel,f);if(options.length<=1)return options[0]??null;if(c.speciesDistributionModel!=='conditional-uniform-canonical-species-v1')fail('mega-species-distribution-required','ruleContext.speciesDistributionModel');const sorted=[...options].sort(),n=integerDraw(sorted.length,c,rng,result,c.speciesDistributionModel);result.trace.push({kind:'mega-species-selection',options:sorted,selected:sorted[n],qualification:'Declared conditional law; HashSet ordering/gameplay law unvalidated.'});return sorted[n];}
function initialPlans(s,m,sel,f,c,rng,result,p){if(fixedPlans[f])return clone(fixedPlans[f]);if(f==='fixed-V'||f==='fixed-horizontal-V')return Array.from({length:6},(_,i)=>{const o=Math.floor(i/2);return f==='fixed-V'?[i*6+o,i*6+5-o]:[o*6+i,(5-o)*6+i];});if(f==='horizontal-from-match'||f==='vertical-from-match')return plansFromMatch(m,f==='vertical-from-match');if(f.startsWith('radius-'))return radiusPlans(s,m,f==='radius-one'?1:2,c);if(randomGeometry(f)){if(f==='zigzag-vertical'&&c.selectorModel!=='legacy-air-selector-v1')fail('mega-selector-model-required','ruleContext.selectorModel');if(['Mega Latias','Mega Latios'].includes(sel.selection.name)&&c.parserModel!=='explicit-latias-latios-enum-v1')fail('mega-parser-model-required','ruleContext.parserModel');return randomPlans(f,c,rng,result);}if(f.startsWith('grow-'))return growPlans(s,sel,f);if(['replace-same-type','erase-same-type','erase-other-type'].includes(f)){p.targetSpecies=chooseSpecies(s,sel,f,c,rng,result);if(f==='replace-same-type'){const at=s.board.flatMap((cell,i)=>cell.icon.pokemonId===p.targetSpecies&&!active(s,i).length?[i]:[]);if(at.length>1&&c.positionDistributionModel!=='conditional-uniform-without-replacement-v1')fail('mega-position-distribution-required','ruleContext.positionDistributionModel');if(at.length<=1)return at.length?[at]:[];const pool=[...at],chosen=[];for(let j=0;j<Math.min(3,at.length);j++){const n=integerDraw(pool.length,c,rng,result,c.positionDistributionModel);chosen.push(pool.splice(n,1)[0]);}return [chosen];}}return [];}

// Claude 2026-10-30: rule context of the resolveMega call in progress (set on entry), read by eligible().
let currentMegaContext=null;
function eligible(s, i, family) {
 const cell = s.board[i], phase = phaseOf(cell,i);
 if ((phase === 'falling' || cell.state.falling) && ['horizontal-from-match','vertical-from-match'].includes(family)) return false;
 // With the player opt-in, icons still falling are not targets (as for the from-match families).
 if ((phase === 'falling' || cell.state.falling) && currentMegaContext?.megaTargetMotionModel === 'skip-falling-v1') return false;
 if (phase === 'falling' || cell.state.falling) fail('mega-target-motion-unresolved', 'board.'+i+'.state');
 if (!['normal','highlighted'].includes(phase) && !active(s,i).length) fail('mega-target-state-unresolved', 'board.'+i+'.state');
 return family === 'zigzag-vertical' ? cell.icon.kind === 'empty' : cell.icon.kind !== 'empty';
}
// Effect.java4310-4311/4526-4527 and their delegates, plus explicit
// KANGASKHAN/AMPHAROS/LATIAS/SCIZOR/MANECTRIC filterPlanBy calls. This policy
// belongs only to planned families. Retained-species findMatches(true) below
// intentionally keeps its independently sourced thaw-only inclusion branch.
function plannedIncludesActive(family) {
 switch (family) {
  case 'horizontal-from-match': case 'vertical-from-match':
  case 'radius-one': case 'radius-two':
  case 'random-vertical-lightning': case 'random-horizontal-lightning':
  case 'zigzag-horizontal': case 'zigzag-vertical':
  case 'fixed-X': case 'fixed-Y': case 'fixed-O': case 'fixed-V':
  case 'fixed-horizontal-V': case 'fixed-center':
  case 'diagonal-upper-right-to-lower-left': case 'diagonal-upper-left-to-lower-right':
   return false;
  default:
   fail('mega-plan-active-policy-required','family');
 }
}
function extras(s, p, sel, family) {
 if (replacement(family)) {
  while (p.plans.length) {
   const plan = p.plans.shift();
   if (!plan.length) continue;
   if (family.startsWith('grow-')) {
    const neighbor = plan[0] + (family === 'grow-above' ? 6 : 1);
    if (active(s,neighbor).length) continue;
    for (const i of plan) {
     if (active(s,i).length) break;
     if (s.board[i].icon.pokemonId !== sel.parent.pokemonId) return [i];
    }
   } else {
    while (plan.length) {
     const i = plan.shift();
     if (!active(s,i).length) {
      if (plan.length) p.plans.push(plan);
      return [i];
     }
    }
   }
  }
  return null;
 }
 const selectors = {
  'self-erasure': cell => cell.icon.pokemonId === sel.parent.pokemonId,
  'erase-rock-block-coin': cell => ['rock','block','coin'].includes(cell.icon.kind),
  'erase-blocks': cell => cell.icon.kind === 'block',
  'erase-barrier-icons': cell => cell.frozen,
  'erase-same-type': cell => p.targetSpecies !== null && cell.icon.pokemonId === p.targetSpecies,
  'erase-other-type': cell => p.targetSpecies !== null && cell.icon.pokemonId === p.targetSpecies
 };
 if (selectors[family]) {
  for (let i=0; i<36; i++) {
   const cell = s.board[i];
   if (!selectors[family](cell)) continue;
   eligible(s,i,family);
   const owners = active(s,i);
   if (owners.length) {
    if (['erase-same-type','erase-other-type'].includes(family) && owners.every(x=>x.kind==='thaw')) return [i];
    continue;
   }
   return [i];
  }
  return null;
 }
 if (!p.plans.length) return null;
 const includeActive = plannedIncludesActive(family);
 return p.plans.shift().filter(i => {
  // Source filterPlanBy excludes active targets before its species predicate.
  // In particular no scheduling-time thaw/claim invalidation touches them.
  if (!includeActive && active(s,i).length) return false;
  return eligible(s,i,family);
 });
}
function replaceAt(s,at,sel,result){for(const i of at){if(active(s,i).length)continue;const before=clone(s.board[i]);removeClaims(s,[i],result);s.board[i].icon={kind:'pokemon',pokemonId:sel.parent.pokemonId};delete s.board[i].state.legacyMetal;result.trace.push({kind:'mega-replace',index:i,before,after:clone(s.board[i]),layersPreserved:true});}project(s);}

function sameOperation(a, b) {
 if (Object.is(a,b)) return true;
 if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
 const keys = Object.keys(a);
 if (keys.length !== Object.keys(b).length) return false;
 return keys.every(key => Object.hasOwn(b,key) && sameOperation(a[key],b[key]));
}
function operationRevision(s, event, expected) {
 if (!int(s.revision,1) || !int(event?.inputRevision,1) || !int(expected?.inputRevision,1) || event.inputRevision !== s.revision || expected.inputRevision !== s.revision) {
  fail('mega-operation-revision-stale','event.inputRevision');
 }
}
function repeatSourceState(sel) {
 return {
  megaName:sel.selection.name, megaPokemonId:sel.parent.pokemonId,
  baseType:sel.base, evolvedType:sel.type, threshold:sel.threshold,
  msu:sel.selection.msu, stone:sel.battle.stone.value,
  evolved:sel.battle.evolved, gauge:sel.battle.gauge.value
 };
}
function continuationCheck(s, p, sel) {
 bind(s,p);
 if (p.megaName !== sel.selection.name || p.megaPokemonId !== sel.parent.pokemonId || !int(p.value) || !dense(p.plans) || p.plans.some(plan=>!dense(plan)||plan.some(i=>!int(i,0,35))) || !(p.targetSpecies===null||text(p.targetSpecies)) || !dense(p.persistence) || p.persistence.some(i=>!int(i,0,35)) || !int(p.gaugeIcons) || !text(p.ownerId)) {
  fail('mega-continuation-required','event.continuation');
 }
 checkMatch(s,p.match,sel);
 const owner = s.combat.activeEffects.find(row=>row.id===p.ownerId);
 if (!owner || owner.kind !== 'mega' || !sameOperation(owner.indices,p.match.indices)) fail('mega-owner-registration-required','combat.activeEffects');
 return owner;
}
function validateRepeat(s, event, p, sel, family) {
 const owner = continuationCheck(s,p,sel);
 bind(s,event);
 operationRevision(s,event,owner.expectedOperation);
 if (event.kind !== 'mega-repeat' || event.scope !== 'mega-transition' || event.phase !== 'after-source-repeat-delay' || event.delay?.value !== delays(family) || event.delay?.unit !== 'legacy-frame' || event.megaName !== sel.selection.name || event.megaPokemonId !== sel.parent.pokemonId || !sel.battle.evolved) {
  fail('mega-repeat-source-terms-required','event');
 }
 // Exact detached snapshot covers all authoritative continuation contents,
 // including value, remaining ordered plans, retained target and qualification.
 // It is an operation precondition, not a second exact-once discharge ledger.
 if (!object(owner.expectedOperation) || !sameOperation(owner.expectedOperation,event) || !sameOperation(event.sourceState,repeatSourceState(sel))) {
  fail('mega-repeat-operation-stale','event');
 }
}
function scheduleRepeat(s, p, sel, family, result) {
 if (!int(s.revision,1)) fail('mega-operation-revision-stale','revision');
 const owner = s.combat.activeEffects.find(row=>row.id===p.ownerId);
 if (!owner || owner.kind !== 'mega') fail('mega-owner-registration-required','combat.activeEffects');
 const event = {
  kind:'mega-repeat', scope:'mega-transition', ...identity(s),
  inputRevision:s.revision, megaName:sel.selection.name,
  megaPokemonId:sel.parent.pokemonId, sourceState:repeatSourceState(sel),
  continuation:p, delay:{value:delays(family),unit:'legacy-frame'},
  phase:'after-source-repeat-delay',
  requires:['timeline-order','gravity-before-due-effects','gravity-after-due-effects','match-recognition']
 };
 owner.expectedOperation = clone(event);
 result.pendingEvents.push(event);
}
/** @typedef {{numerator:number,denominator:number}} ExactFactor
 * @typedef {{kind:'tap-local',model:string,inputRevision:number,ownerId:string,
 * ordinal:number,center:number,indices:number[],chainId:string,eventId:string}} TapLocalOperation
 * Exact factor product: only the final activation total is floored. Decimal
 * source factors and explicitly supplied arithmetic rationals stay exact. */
export function exactTapBonus({count,ap,typeFactor,status,combo,apu}){
 if(!int(count)||!int(ap)||typeof apu!=='boolean')fail('tap-score-factor-required','damage');
 let n=BigInt(count)*BigInt(ap)*(apu?2n:1n),d=5n;
 for(const factor of [typeFactor,status,combo]){
  if(object(factor)&&Object.keys(factor).sort().join(',')==='denominator,numerator'&&int(factor.numerator)&&int(factor.denominator,1)){
   n*=BigInt(factor.numerator);d*=BigInt(factor.denominator);continue;
  }
  if(typeof factor!=='number'||!Number.isFinite(factor)||factor<0||Object.is(factor,-0))fail('tap-score-factor-required','damage');
  const text=String(factor);if(!/^\d+(\.\d{1,8})?$/.test(text))fail('tap-score-factor-required','damage');
  const [whole,part='']=text.split('.');n*=BigInt(whole+part);d*=10n**BigInt(part.length);
 }
 const value=n/d;if(value>BigInt(Number.MAX_SAFE_INTEGER))fail('tap-score-overflow','damage');return Number(value);
}
export function normalizeTapTarget(name,target,c){
 if(int(target,0,35))return target;
 if(!dense(target)||!target.length||target.some(i=>!int(i,0,35))||new Set(target).size!==target.length)fail('tap-target','action.taps');
 if(target.length===1)return target[0];
 const key=a=>[...a].sort((x,y)=>x-y).join(','),want=key(target),found=[];
 for(let i=0;i<36;i++)if(key(tapGeometry(name,i,c).indices)===want)found.push(i);
 if(found.length!==1)fail('tap-mask-not-unique','action.taps');return found[0];
}
function validateModeledTaps(s,a){
 const out={ok:false,supported:true,issues:[],action:clone(a),wholeActionComplete:false,scope:'tap-validation',versions:{rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,megaModel:MEGA_MODEL_VERSION}};
 try{
  selectTemporalPolicy(s.analysis?.timeline);
  if(s.schemaVersion!==1||s.rules?.rulesVersion!==RULES_VERSION||!['Mobile','3DS'].includes(s.rules?.platform)||s.provenance?.dataVersion!==DATA_VERSION)fail('mega-context-unresolved','scenario.rules');
  if(!object(a)||!int(a.elapsedMs)||!dense(a.taps)||!dense(a.waits))fail('action-timing','action');
  const maximum=tapMax(familyByName.get(s.team?.mega?.name));out.maximumTaps=maximum;out.allowanceScope='per-activation';
  for(const kind of ['taps','waits']){let previous=-1;for(const e of a[kind]){
   if(!object(e)||!int(e.atMs)||e.atMs<previous||(kind==='taps'&&e.atMs<a.elapsedMs))fail('action-timing','action.'+kind);previous=e.atMs;
   if(kind==='taps'){if(!maximum)fail('mega-not-tapper','action.taps');normalizeTapTarget(s.team.mega.name,e.target,{...s.analysis.timeline.context,megaModel:MEGA_MODEL_VERSION});}
   else if(!int(e.durationMs))fail('action-timing','action.waits');
  }}
  out.issues.push(...validateIntervals(a));
  if(s.rules.mode==='timed'){
   const h=s.analysis.windowMs;if(h?.state!=='known'||!int(h.value))fail('action-window-required','analysis.windowMs');
   if(a.elapsedMs>=h.value||a.taps.some(t=>t.atMs>=h.value))fail('action-horizon-input-cutoff','action');
   if(a.waits.some(w=>w.atMs+w.durationMs>h.value))fail('action-horizon','action.waits');
  }
  out.ok=out.issues.length===0;
 }catch(e){if(!e.code)throw e;out.issues.push({code:e.code,path:e.path??'',message:e.message});out.supported=false;}return out;
}
/** Detached local transaction. Engine owns clock, occurrence IDs and adoption. */
function tapTransition(s,e,c,result,sel,f){
 const policy=selectTemporalPolicy(s.analysis?.timeline);registries(s,e.kind==='mega-match');identity(s);history(s,true);
 if(policy.tappers[sel.selection.name]?.maximum!==tapMax(f))fail('tap-model-dependency-mismatch','team.mega');
 if(c.layerModel!=='legacy-cell-cloud-v1')fail('mega-layer-model-required','ruleContext.layerModel');
 let p;
 if(e.kind==='mega-match'){
  checkMatch(s,e.match,sel);if(e.eventId!==s.combat.matchEventId||!e.match.mega||!sel.battle.evolved)fail('mega-match-state-mismatch','event');
  if(e.match.indices.some(i=>active(s,i).length))fail('mega-activation-owner-unresolved','combat.activeEffects');
  const frozen=e.match.indices.filter(i=>s.board[i].frozen);
  if(frozen.length===e.match.length)fail('tap-all-frozen-registration-required','event');
  const score=scores(s,e.match,sel,c);
  // Validate every captured factor before opening or taking ownership.
  exactTapBonus({count:0,...score});if(!int(score.main))fail('tap-score-overflow','damage.main');
  removeClaims(s,e.match.indices,result);for(const i of frozen)s.board[i].frozen=false;
  p={...identity(s),inputRevision:s.revision,model:TAP_PROFILE,ownerId:'tap:'+s.combat.matchEventId,
   match:clone(e.match),score:{ap:score.ap,type:score.type,typeFactor:score.typeFactor,status:score.status,combo:score.combo,apu:score.apu,main:score.main},
   maximum:tapMax(f),accepted:0,value:0,originalFrozen:frozen};
  register(s,{id:p.ownerId,kind:'mega',indices:clone(p.match.indices),expectedOperation:clone(p)});
  result.comboIncrement=1;result.tapWindow=p;result.trace.push({kind:'tap-activation-registered',ownerId:p.ownerId,originalFrozen:frozen,capturedScore:clone(p.score),model:policy.id});return;
 }
 p=clone(e.continuation);bind(s,p);
 const owner=s.combat.activeEffects.find(x=>x.id===p?.ownerId);
 if(p.model!==TAP_PROFILE||p.inputRevision!==s.revision||!owner||owner.kind!=='mega'||!sameOperation(owner.expectedOperation,p)||!sameOperation(owner.indices,p.match.indices))fail('tap-operation-stale','event.continuation');
 if(e.kind==='mega-tap'){
  if(p.accepted>=p.maximum)fail('tap-allowance-exhausted','event');
  const center=normalizeTapTarget(sel.selection.name,e.target,c),mask=tapGeometry(sel.selection.name,center,c).indices;
 const eligible=mask.filter(i=>!active(s,i).length),removed=[],layers=[],layerReceipts=[];
  // Whole preflight precedes claim invalidation, reservation and allowance.
  for(const i of eligible){const cell=s.board[i],phase=phaseOf(cell,i);
   if(Object.keys(cell.state).some(k=>!['phase','falling','active','claimed','original','legacyMetal'].includes(k))||!['empty','pokemon','rock','block','coin'].includes(cell.icon.kind)||typeof cell.frozen!=='boolean'||typeof cell.cloud!=='boolean'||!['normal','highlighted','falling'].includes(phase)||
    cell.state.falling&&(!dense(e.positions)||!int(e.positions[i],0,15)))fail('tap-target-metadata-unresolved','board.'+i);
   if(cell.icon.kind==='pokemon')member(s,cell.icon.pokemonId);
   if(cell.icon.kind==='block'&&![1,2,3,4,5,'METAL'].includes(cell.state.legacyMetal))fail('tap-target-metadata-unresolved','board.'+i+'.state.legacyMetal');
  }
 const changed=eligible.filter(i=>s.board[i].icon.kind!=='empty'||s.board[i].cloud);
 for(const claim of s.combat.claims.filter(x=>x.indices.some(i=>eligible.includes(i)))){
  if(claim.inputRevision!==s.revision||claim.chainId!==s.combat.chainId||claim.model!==TIMELINE_MODEL_VERSION||!object(claim.match)||
   !sameOperation(claim.indices,claim.match.indices)||claim.indices.some(i=>iconKey(s.board[i].icon)!==iconKey(claim.match.icon)))fail('tap-inactive-claim-binding-unresolved','combat.claims');
 }
  const operation={kind:'tap-local',model:TAP_PROFILE,...identity(s),inputRevision:s.revision,ownerId:p.ownerId,ordinal:p.accepted,center,indices:clone(changed)};
 removeClaims(s,eligible,result);
  const localId=p.ownerId+':local:'+p.accepted;
  if(changed.length)register(s,{id:localId,kind:'erase',indices:clone(changed),operation:clone(operation)});
  for(const i of changed){const before=clone(s.board[i]);if(before.icon.kind!=='empty'){removed.push(i);s.board[i].icon={kind:'empty'};s.board[i].frozen=false;s.board[i].state={original:false};}
   if(before.cloud){layers.push(i);layerReceipts.push({index:i,layer:'cloud'});s.board[i].cloud=false;}
   if(before.frozen)layerReceipts.push({index:i,layer:'frozen'});
   result.trace.push({kind:before.icon.kind==='empty'?'tap-layer-cleared':'tap-icon-erased',index:i,before,operation:clone(operation)});
  }
  if(changed.length)removeOwn(s,localId);
  p.accepted++;p.value+=removed.length;owner.expectedOperation=clone(p);project(s);
  result.tapWindow=p;result.tapCommit={operation,removed,layers,layerReceipts,changed,skipped:mask.filter(i=>!eligible.includes(i)),reservationId:localId};
  result.trace.push({kind:'tap-local-committed',...clone(result.tapCommit),accepted:p.accepted,maximum:p.maximum,value:p.value,atomic:true});return;
 }
 if(e.kind!=='mega-tap-close')fail('mega-event-unsupported','event.kind');
 const bonus=exactTapBonus({count:p.value,...p.score}),main=p.score.main;
 if(!int(main+bonus))fail('tap-score-overflow','damage');
 result.scoreReceipts=[{role:'bonus',raw:bonus},{role:'main',raw:main}];
 damage(s,main,bonus,result);removeOwn(s,p.ownerId);
 scheduleErase(s,p.match.indices,'main',true,[],sel,result,p.ownerId);
 result.tapClosed={accepted:p.accepted,value:p.value,ownerId:p.ownerId,mainOwnerId:result.pendingEvents.find(x=>x.role==='main').ownerId};
 if(s.skillHistory.values.comboModifiers.length)result.pendingEvents.push({kind:'combo-modifier-clear-required',scope:'engine',phase:'chain-end',chainId:s.combat.chainId});
}
function persistent(s,e,c,rng,result,sel,f){
 if(tapMax(f)&&selectTemporalPolicy(s.analysis?.timeline))return tapTransition(s,e,c,result,sel,f);
 if(tapMax(f))fail('tap-window-clock-unresolved','event','Source-backed masks cannot supply clock/window/ordered gravity/layers/repeat/closure.');
 if(c.layerModel!=='legacy-cell-cloud-v1')fail('mega-layer-model-required','ruleContext.layerModel');registries(s);identity(s);history(s,true);let p;
 if (e.kind === 'mega-repeat') {
  p = clone(e.continuation);
  validateRepeat(s,e,p,sel,f);
 }
 else {
  if(e.kind!=='mega-match')fail('mega-event-unsupported','event.kind');checkMatch(s,e.match,sel);if(e.eventId!==s.combat.matchEventId)fail('mega-event-identity-required','event.eventId');
  if(!sel.battle.evolved||e.match.icon.pokemonId!==sel.parent.pokemonId||e.match.mega!==true)fail('mega-match-state-mismatch','event.match.mega');
  const m=e.match,frozen=m.indices.filter(i=>s.board[i].frozen);
  if(frozen.length===m.length){for(const i of frozen)s.board[i].frozen=false;removeClaims(s,m.indices,result);result.comboIncrement=0;result.pendingEvents.push({kind:'thaw-delay-required',scope:'timeline',indices:[...frozen],...identity(s),additionalDelay:'THAW_DELAY-unresolved'});return;}
  if(m.indices.some(i=>active(s,i).length))fail('mega-activation-owner-unresolved','combat.activeEffects');
  removeClaims(s,m.indices,result);for(const i of frozen)s.board[i].frozen=false;
  p={...identity(s),megaName:sel.selection.name,megaPokemonId:sel.parent.pokemonId,ownerId:'mega:'+s.combat.matchEventId,match:clone(m),value:0,plans:[],targetSpecies:null,persistence:frozen,gaugeIcons:m.length-frozen.length,syntheticLocalContinuation:false};
  register(s,{id:p.ownerId,kind:'mega',indices:[...m.indices]});result.comboIncrement=1;
  p.plans=initialPlans(s,m,sel,f,c,rng,result,p);
  if(e.seededContinuation!==undefined){if(e.syntheticLocalContinuation!==true||!object(e.seededContinuation)||!int(e.seededContinuation.value)||!dense(e.seededContinuation.plans)||e.seededContinuation.plans.some(a=>!dense(a)||a.some(i=>!int(i,0,35))))fail('mega-synthetic-continuation-required','event.seededContinuation');p.value=e.seededContinuation.value;p.plans=clone(e.seededContinuation.plans);p.targetSpecies=e.seededContinuation.targetSpecies;p.syntheticLocalContinuation=true;result.trace.push({kind:'synthetic-local-continuation',reachabilityEstablished:false});}
  result.trace.push({kind:'mega-plan',family:f,plans:clone(p.plans),targetSpecies:p.targetSpecies,unit:'legacy-frame'});
 }
 const at=extras(s,p,sel,f); // Source fetches whole group before testing prior value limit.
 if(at===null||p.value>=limits(f)){
  const score=scores(s,p.match,sel,c),baseBonus=replacement(f)?0:f==='erase-rock-block-coin'?p.value*50*score.typeFactor:['erase-blocks','erase-barrier-icons'].includes(f)?p.value*100*score.typeFactor:p.value*(score.ap*0.2*score.typeFactor);
  const bonus=baseBonus*score.combo*score.status*(replacement(f)||f==='erase-rock-block-coin'||['erase-blocks','erase-barrier-icons'].includes(f)?1:score.apu?2:1);
  removeOwn(s,p.ownerId);result.typeDuringScore=score.type;damage(s,score.main,bonus,result);
  gauge(s,sel,p.gaugeIcons,result,'after-main-score');scheduleErase(s,p.match.indices,'main',true,p.persistence,sel,result,p.ownerId);
  result.trace.push({kind:'mega-finished',family:f,value:p.value,targetSpecies:p.targetSpecies,syntheticLocalContinuation:p.syntheticLocalContinuation});
  if(s.skillHistory.values.comboModifiers.length)result.pendingEvents.push({kind:'combo-modifier-clear-required',scope:'engine',phase:'chain-end',chainId:s.combat.chainId});return;
 }
 const unique=[...new Set(at.filter(i=>!active(s,i).length))];p.value+=unique.length;
 result.trace.push({kind:'mega-extra',indices:clone(at),counted:unique,valueAfter:p.value,valueLimit:limits(f),capCheckedBeforeGroup:true});
 if(replacement(f))replaceAt(s,at,sel,result);else scheduleErase(s,[...new Set(at)],'extra',true,[],sel,result,p.ownerId);
 scheduleRepeat(s,p,sel,f,result);
}

function eraseEvent(s, event, c, result, sel) {
 if (c.layerModel !== 'legacy-cell-cloud-v1') fail('mega-layer-model-required','ruleContext.layerModel');
 registries(s);
 bind(s,event);
 if (event.megaName !== sel.selection.name || event.megaPokemonId !== sel.parent.pokemonId || typeof event.force !== 'boolean' || !dense(event.retained)) fail('mega-erase-event-required','event');
 indices(event.indices,'event.indices');
 const owner = s.combat.activeEffects.find(row=>row.id===event.ownerId);
 if (!owner || owner.kind !== 'erase' || !sameOperation(owner.indices,event.indices)) fail('mega-owner-registration-required','event.ownerId');
 // Matching two stale copies is insufficient: both must name this positive
 // current revision before owner retirement, board changes or pending events.
 operationRevision(s,event,owner.operation);
 if (!object(owner.operation) || Object.entries(owner.operation).some(([key,value])=>!sameOperation(event[key],value))) fail('mega-erase-operation-stale','event');
 removeOwn(s,event.ownerId);
 for (const i of event.indices) {
  if (active(s,i).length) fail('mega-erase-other-owner-unresolved','board.'+i);
  if (s.combat.claims.some(q=>q.indices.includes(i))) fail('mega-erase-new-claim-unresolved','board.'+i);
  if (event.force || !event.retained.includes(i)) {
   const before = clone(s.board[i]);
   s.board[i].icon = {kind:'empty'};
   s.board[i].frozen = false;
   if (event.force) s.board[i].cloud = false;
   s.board[i].state = {original:false};
   result.trace.push({kind:'mega-erased',index:i,before,force:event.force});
  } else {
   result.pendingEvents.push({kind:'thaw-delay-required',scope:'timeline',indices:[i],...identity(s),additionalDelay:'THAW_DELAY-unresolved'});
  }
 }
 project(s);
 result.pendingEvents.push({kind:'gravity-match-recognition-required',scope:'engine',reason:'Local erasure complete; Task6 composes gravity, skyfall and subsequent events.'});
}
/** Incomplete results preserve detached input state, no damage or pending events.
 * Attempted draws are diagnostics only; the caller discards an incomplete trial. */
export function resolveMega(combatState,event,ruleContext,rng){currentMegaContext=ruleContext;const result={status:'incomplete',scope:'mega-transition',wholeActionComplete:false,inputRevision:combatState?.revision,versions:{platform:ruleContext?.platform,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,megaModel:MEGA_MODEL_VERSION,skillModel:SKILL_MODEL_VERSION,damageModel:DAMAGE_MODEL_VERSION},combatState:clone(combatState),trace:[],pendingEvents:[],issues:[],evidence:clone(sourceEvidence)};try{const s=clone(combatState),c=ruleContext;context(s,c);const sel=selectedMega(s,c);result.ruleId=sel.selection.name;result.family=sel.family;result.evidence.push(...clone(sel.record.evidence));result.sourceConflicts=sourceConflicts(sel.record,sel.family);if(!object(event))fail('mega-event-required','event');if(event.kind==='mega-gauge-increment'){identity(s);if(event.scope!=='mega-transition'||event.phase!=='before-main-score'||event.unit!=='icons'||event.ordinaryMatchedIconsIncluded!==false||event.megaName!==sel.selection.name||event.megaPokemonId!==sel.parent.pokemonId||!['Mega Boost','Mega Boost+','Mega Boost++'].includes(event.ruleId)||event.amount!==({'Mega Boost':3,'Mega Boost+':6,'Mega Boost++':9}[event.ruleId]))fail('mega-gauge-event-required','event');if(event.sourceCapture)validateCapture(s,event,c,sel);const beforeGauge=sel.battle.gauge.value,beforeEvolved=sel.battle.evolved;gauge(s,sel,event.amount,result,'before-main-score');if(event.sourceCapture)result.appliedGauge={modelVersion:MEGA_MODEL_VERSION,sourceCapture:clone(event.sourceCapture),megaName:sel.selection.name,megaPokemonId:sel.parent.pokemonId,before:beforeGauge,after:sel.battle.gauge.value,evolvedBefore:beforeEvolved,evolvedAfter:sel.battle.evolved,amount:event.amount};result.pendingEvents.push({kind:'main-score-after-gauge-required',scope:'mega-transition',phase:'after-skill-gauge',reason:'Resolve original ordinary match/current scorer type/normal matched gauge separately.'});}else if(['ordinary-main-score','ordinary-matched-gauge','ordinary-matched-gauge-required','main-score-after-gauge-required'].includes(event.kind))ordinary(s,event,c,result,sel);else if(event.kind==='mega-erase')eraseEvent(s,event,c,result,sel);else if(['mega-match','mega-repeat','mega-tap','mega-tap-close'].includes(event.kind))handlers.get(sel.family)(s,event,c,rng,result,sel);else fail('mega-event-unsupported','event.kind');result.status='complete';result.combatState=s;return result;}catch(error){if(!error.code)throw error;result.reason=error.code;result.issues.push({code:error.code,path:error.path??'',message:error.message});result.pendingEvents=[];delete result.damage;return result;}}
/** Source-selected spatial diagnostics; no erasure/time/layer legality claim. */
export function tapGeometry(name,target,c){if(c?.rulesVersion!==RULES_VERSION||c.dataVersion!==DATA_VERSION||c.megaModel!==MEGA_MODEL_VERSION||!['Mobile','3DS'].includes(c.platform))fail('mega-context-unresolved','ruleContext');const f=familyByName.get(name);if(!tapMax(f))fail('mega-not-tapper','team.mega.name');if(!int(target,0,35))fail('tap-target','target');const row=Math.floor(target/6),col=target%6,at=[];for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(f!=='tap-3x3-one'&&Math.abs(dr)+Math.abs(dc)>1)continue;const r=row+dr,k=col+dc;if(r>=0&&r<6&&k>=0&&k<6)at.push(r*6+k);}return {indices:at,scope:'tap-geometry',wholeActionComplete:false,sourceAssertions:name==='Mega Beedrill'?['Tappers guide centered3x3','Beedrill guide corner2x2']:['Tappers guide Pinsir five-cell cross','Tyranitar guide exact B3 cross'],edgeQualification:f==='tap-3x3-one'?'Centered/corner assertions; all edge/layer transitions unobserved':'Cross-edge clipping conditional, gameplay unresolved',pendingRequirements:['tap-window-clock','ordered-gravity','layers','repeats','closure'],observedGameParity:false};}
export function validateTaps(scenario,action){if(scenario?.analysis?.timeline?.temporalProfile!==undefined||scenario?.analysis?.timeline?.cadenceProfile!==undefined)return validateModeledTaps(scenario,action);const result={ok:false,supported:true,issues:[],action:clone(action),wholeActionComplete:false,scope:'tap-validation',versions:{rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,megaModel:MEGA_MODEL_VERSION}},add=(code,path)=>result.issues.push({code,path,message:code});if(!object(action)||!int(action.elapsedMs)){add('action-timing','action.elapsedMs');return result;}if(scenario?.schemaVersion!==1||scenario.rules?.rulesVersion!==RULES_VERSION||!['Mobile','3DS'].includes(scenario.rules?.platform)||scenario.provenance?.dataVersion!==DATA_VERSION){result.supported=false;add('mega-context-unresolved','scenario.rules');return result;}if(action.taps?.length&&!familyByName.has(scenario.team?.mega?.name)){result.supported=false;add('mega-selection-required','team.mega');return result;}for(const kind of ['taps','waits']){if(!dense(action[kind])){add('action-timing','action.'+kind);continue;}let previous=-1;for(let i=0;i<action[kind].length;i++){const e=action[kind][i];if(!object(e)||!int(e.atMs)||e.atMs<previous){add('action-timing',`action.${kind}.${i}`);continue;}previous=e.atMs;if(e.atMs<action.elapsedMs)add('action-timing',`action.${kind}.${i}.atMs`);if(kind==='taps'&&!int(e.target,0,35))add('tap-target',`action.taps.${i}.target`);if(kind==='waits'&&!int(e.durationMs))add('action-timing',`action.waits.${i}.durationMs`);if(scenario.rules?.mode==='timed'){if(scenario.analysis?.windowMs?.state!=='known'||!int(scenario.analysis.windowMs.value)){add('action-window-required','analysis.windowMs');result.supported=false;}else if(e.atMs+(kind==='waits'?e.durationMs:0)>scenario.analysis.windowMs.value)add('action-horizon',`action.${kind}.${i}`);}}}if(!dense(action.taps)||!dense(action.waits))return result;const f=familyByName.get(scenario.team?.mega?.name),maximum=tapMax(f);if(action.taps.length&&!maximum)add('mega-not-tapper','action.taps');if(maximum&&action.taps.length>maximum)add('tap-count','action.taps');if(maximum){result.maximumTaps=maximum;result.sourceOptionalTaps=scenario.team.mega.name==='Mega Tyranitar';result.supported=false;add('tap-window-clock-unresolved','action.taps');if(new Set(action.taps.map(t=>t.target)).size!==action.taps.length)add('tap-repeat-unresolved','action.taps');if(action.taps.some((t,i)=>i&&t.atMs===action.taps[i-1].atMs))add('tap-event-tie-unresolved','action.taps');}if(action.waits.length){result.supported=false;add('wait-game-clock-unresolved','action.waits');}result.ok=result.supported&&result.issues.length===0;return result;}



/** Task4 E10/E11/E12 inherit pins from their result. This adapter binds detached
 * payloads and original emission ordinals, never a gameplay tie order.
 * Task6 owns one exact-once discharge ledger; these kernels remain reusable. */
export function captureMegaSkillEvents(skillResult,c){
 const out={status:'incomplete',events:[],issues:[],scope:'mega-skill-event-capture',wholeActionComplete:false};
 try{
  const q=skillResult,s=q?.combatState;context(s,c);identity(s);const sel=selectedMega(s,c);
  if(q.status!=='complete'||q.scope!=='skill-transition'||q.wholeActionComplete!==false||q.inputRevision!==s.revision||!int(q.inputRevision,1)||!dense(q.pendingEvents))fail('mega-skill-result-required','skillResult');
  const expected={platform:c.platform,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,skillModel:SKILL_MODEL_VERSION,damageModel:DAMAGE_MODEL_VERSION};
  if(!object(q.versions)||Object.entries(expected).some(([k,v])=>q.versions[k]!==v))fail('mega-skill-result-pins-required','skillResult.versions');
  if(!['Mega Boost','Mega Boost+','Mega Boost++'].includes(q.ruleId))fail('mega-skill-origin-required','skillResult.ruleId');
  const kinds=['mega-gauge-increment','main-score-after-gauge-required','ordinary-matched-gauge-required'];
  const entries=q.pendingEvents.flatMap((event,ordinal)=>kinds.includes(event?.kind)?[{event,ordinal}]:[]),bonus=entries.filter(x=>x.event.kind==='mega-gauge-increment'),deferred=entries.filter(x=>x.event.kind==='main-score-after-gauge-required'),normal=entries.filter(x=>x.event.kind==='ordinary-matched-gauge-required');
  if(!entries.length||!((bonus.length===1&&deferred.length===1&&!normal.length)||(normal.length===1&&!bonus.length&&!deferred.length)))fail('mega-skill-event-set-required','skillResult.pendingEvents');
  if(bonus.length&&(q.contribution!=='mega-gauge-event-only'||q.damage!==undefined||q.activation?.activated!==true))fail('mega-skill-origin-required','skillResult.contribution');
  if(normal.length&&(!object(q.damage)||!Number.isFinite(q.damage.raw)||q.damage.raw<0))fail('mega-skill-realized-score-required','skillResult.damage');
  const m=(deferred[0]??normal[0]).event.match;checkMatch(s,m,sel);
  const sourceOrigin=JSON.stringify([s.revision,s.combat.chainId,s.combat.matchEventId,q.ruleId]),ordinaryGaugeIcons=m.icon.pokemonId===sel.parent.pokemonId?m.indices.filter(i=>!s.board[i].frozen).length:0;
  out.events=entries.map(({event,ordinal})=>({...clone(event),sourceCapture:{inputRevision:q.inputRevision,versions:clone(expected),chainId:s.combat.chainId,matchEventId:s.combat.matchEventId,ordinal,gaugeOrdinal:bonus[0]?.ordinal??null,origin:sourceOrigin,sourceRuleId:q.ruleId,initialMega:{name:sel.selection.name,pokemonId:sel.parent.pokemonId,gauge:sel.battle.gauge.value,evolved:sel.battle.evolved,stone:sel.battle.stone.value},ordinaryGaugeIcons,originalMatch:clone(m)}}));
  out.status='complete';return out;
 }catch(error){if(!error.code)throw error;out.reason=error.code;out.issues.push({code:error.code,path:error.path??'',message:error.message});out.events=[];return out;}
}
function validateCapture(s,e,c,sel){
 const x=e.sourceCapture;if(!object(x)||x.inputRevision!==s.revision||!int(x.ordinal)||!int(x.inputRevision,1)||x.chainId!==s.combat.chainId||x.matchEventId!==s.combat.matchEventId||!['Mega Boost','Mega Boost+','Mega Boost++'].includes(x.sourceRuleId)||x.origin!==JSON.stringify([s.revision,s.combat.chainId,s.combat.matchEventId,x.sourceRuleId]))fail('mega-skill-capture-stale','event.sourceCapture');
 const expected={platform:c.platform,rulesVersion:RULES_VERSION,dataVersion:DATA_VERSION,skillModel:SKILL_MODEL_VERSION,damageModel:DAMAGE_MODEL_VERSION};
 if(!object(x.versions)||Object.entries(expected).some(([k,v])=>x.versions[k]!==v))fail('mega-skill-capture-pins-required','event.sourceCapture.versions');
 const b=x.initialMega;if(!object(b)||b.name!==sel.selection.name||b.pokemonId!==sel.parent.pokemonId||!int(b.gauge,0,sel.threshold)||typeof b.evolved!=='boolean'||typeof b.stone!=='boolean'||!int(x.ordinaryGaugeIcons,0,6))fail('mega-skill-capture-required','event.sourceCapture.initialMega');
 checkMatch(s,x.originalMatch,sel);
 if(e.match&&JSON.stringify(e.match)!==JSON.stringify(x.originalMatch))fail('mega-skill-capture-match-stale','event.match');
 if(e.kind!=='main-score-after-gauge-required'&&(sel.battle.gauge.value!==b.gauge||sel.battle.evolved!==b.evolved||sel.battle.stone.value!==b.stone))fail('mega-skill-capture-state-stale','battle.mega');
}
function validateDeferred(s,e,c,sel){
 if(e.phase!=='after-skill-gauge'||e.scope!=='mega-transition'||e.ordinaryMatchedGaugePhase!=='after-main-score')fail('mega-deferred-score-phase-required','event');
 validateCapture(s,e,c,sel);const x=e.sourceCapture,r=e.appliedGauge,b=x.initialMega,amount={'Mega Boost':3,'Mega Boost+':6,'Mega Boost++':9}[x.sourceRuleId];
 if(!object(r)||r.modelVersion!==MEGA_MODEL_VERSION||r.megaName!==sel.selection.name||r.megaPokemonId!==sel.parent.pokemonId||r.before!==b.gauge||r.after!==Math.min(sel.threshold,b.gauge+amount)||r.amount!==amount||r.evolvedBefore!==b.evolved||r.evolvedAfter!==(r.after>=sel.threshold)||!b.stone||b.evolved||sel.battle.gauge.value!==r.after||sel.battle.evolved!==r.evolvedAfter||!object(r.sourceCapture)||r.sourceCapture.origin!==x.origin||r.sourceCapture.ordinal!==x.gaugeOrdinal||r.sourceCapture.chainId!==x.chainId||r.sourceCapture.matchEventId!==x.matchEventId||JSON.stringify(r.sourceCapture.versions)!==JSON.stringify(x.versions))fail('mega-applied-gauge-receipt-required','event.appliedGauge');
}



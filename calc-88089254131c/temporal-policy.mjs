/** Pure policy only. All temporal extrapolations are opt-in engineering models.
 * Rational values are JSON data; BigInt is used only during exact arithmetic.
 * This module never sees a board, queue, cache, score or random stream. */
export const TEMPORAL_POLICY_VERSION='shuffle-calc-temporal-policy-2026-10-16-v1';
export const TAP_PROFILE='hypothetical-live-tap-window-v1';
export const CADENCE_PROFILE='modeled-native-unit-cadence-v1';
/** @typedef {{numerator:number,denominator:number}} Rational
 * @typedef {{openUnits:number,deadlineUnits:number,maximum:number,accepted:number}} InputWindow
 * @typedef {{wallUnits:number,nativeUnits:number,countdownUnits:number|null}} ClockCoordinates */
const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
export const TEMPORAL_POLICY=freeze({id:TAP_PROFILE,version:TEMPORAL_POLICY_VERSION,
 cadence:CADENCE_PROFILE,q:{numerator:25,denominator:3},windowMs:3000,
 thawDelayNative:82,mainDelayNative:82,thawModel:'hypothetical-thaw-delay-82-v1',mainDelayModel:'hypothetical-tap-main-delay-82-v1',clock:'rational-wall-countdown-native-v1',
 tappers:{'Mega Beedrill':{mask:'centered-3x3-clipped',maximum:1},'Mega Pinsir':{mask:'cross-clipped',maximum:2},
  'Mega Camerupt':{mask:'cross-clipped',maximum:2},'Mega Rayquaza (Shiny)':{mask:'cross-clipped',maximum:2},
  'Mega Charizard X (Shiny)':{mask:'cross-clipped',maximum:2},'Mega Tyranitar':{mask:'cross-clipped',maximum:3},'Mega Aggron':{mask:'cross-clipped',maximum:3}},
 bonusCoefficient:{numerator:1,denominator:5},allowance:'per-activation; valid zero-hit consumes; unused expires',
 dependencies:{gravity:'legacy-native-16-v1',layers:'legacy-cell-cloud-v1',ownership:'revision/source/operation/occurrence-bound'},
 localEffect:'atomic-live-force-removal-v1',bonus:'activation-floor-no-ordinal-combo-v1',
 admission:'exclusive-input-inclusive-due-work-v1',terminal:'hypothetical-admitted-causal-drainage-v1',
 input:'absolute-integer-ms-mask-center-v1',laterWindows:'zero-tap-deadline; immediate-after-timer0',
 evidence:{ruling:'tap-clock-model-ruling.md',sha256:'f35e3a7ca2167164a06952c0dfeece659a51867950025f54cb8948a40a4f83e3',observed:false,humanConfirmed:false},
 assumptions:['q25/3 is not a verified native mapping','integer native observations change invocation cadence',
 'all seven3000ms windows pause ordinary physics and countdown','local force-removal/layers/ownership and82native protection are modeled',
 'bonus factor generalization and one activation-level floor are modeled','timer0/HP0 causal drainage and shared H are modeled']});
function fail(code,path='analysis.timeline'){throw Object.assign(new RangeError(code),{code,path});}
export function selectTemporalPolicy(t){
 if(t?.temporalProfile===undefined&&t?.cadenceProfile===undefined)return null;
 if(t?.temporalProfile!==TAP_PROFILE||t?.cadenceProfile!==CADENCE_PROFILE)fail('temporal-profile-unrecognized');
 if(t.terminalModel!==undefined&&t.terminalModel!==TEMPORAL_POLICY.terminal)fail('temporal-profile-dependency-conflict');
 return TEMPORAL_POLICY;
}
const safe=n=>{const v=Number(n);if(!Number.isSafeInteger(v))fail('temporal-arithmetic-overflow');return v;};
function gcd(a,b){a=a<0n?-a:a;while(b){const t=a%b;a=b;b=t;}return a;}
export function rational(n,d=1){if(!Number.isSafeInteger(n)||!Number.isSafeInteger(d)||d<=0)fail('temporal-rational-required');return fromBig(BigInt(n),BigInt(d));}
function fromBig(n,d){const g=gcd(n,d);return {numerator:safe(n/g),denominator:safe(d/g)};}
export function add(a,b){return fromBig(BigInt(a.numerator)*BigInt(b.denominator)+BigInt(b.numerator)*BigInt(a.denominator),BigInt(a.denominator)*BigInt(b.denominator));}
export function compare(a,b){const x=BigInt(a.numerator)*BigInt(b.denominator)-BigInt(b.numerator)*BigInt(a.denominator);return x<0n?-1:x>0n?1:0;}
export function nativeToWall(n){return fromBig(BigInt(n.numerator)*25n,BigInt(n.denominator)*3n);}
export function wallToNative(n){return fromBig(BigInt(n.numerator)*3n,BigInt(n.denominator)*25n);}
export function validateIntervals(a){
 const out=[],positive=(a.waits??[]).filter(w=>w.durationMs>0);let end=-1;
 for(const w of positive){if(!Number.isSafeInteger(w.atMs+w.durationMs)){out.push({code:'wait-overflow',path:'action.waits'});continue;}
  if(w.atMs<end)out.push({code:'wait-overlap',path:'action.waits'});end=Math.max(end,w.atMs+w.durationMs);
  if([a.elapsedMs,...(a.taps??[]).map(t=>t.atMs)].some(t=>t>=w.atMs&&t<w.atMs+w.durationMs))out.push({code:'wait-input-conflict',path:'action.waits'});
 }return out;
}
/** Internal shared units are1/3ms. Native integer boundaries are multiples25.
 * Choosing an input/cutoff between native boundaries does not call physics. */
export function nextBoundary({wallUnits,nativeUnits,nextNative,inputMs=null,deadlineUnits=null,horizonMs=null,countdownUnits=null,paused=false}){
 const candidates=[];
 if(!paused&&Number.isFinite(nextNative))candidates.push({kind:'native',units:wallUnits+nextNative*25-nativeUnits});
 if(inputMs!==null)candidates.push({kind:'input',units:inputMs*3});
 if(deadlineUnits!==null)candidates.push({kind:'deadline',units:deadlineUnits});
 if(horizonMs!==null)candidates.push({kind:'H',units:horizonMs*3});
 if(!paused&&countdownUnits!==null&&countdownUnits>0)candidates.push({kind:'timer0',units:wallUnits+countdownUnits});
 const relevant=candidates.filter(x=>x.units>=wallUnits);
 if(!relevant.length)return null;
 const at=Math.min(...relevant.map(x=>x.units));if(!Number.isSafeInteger(at))fail('temporal-arithmetic-overflow');
 return {units:at,kinds:relevant.filter(x=>x.units===at).map(x=>x.kind)};
}
export function windowPolicy(openUnits,maximum,timer0=false){
 if(!Number.isSafeInteger(openUnits)||![1,2,3].includes(maximum))fail('tap-window-policy-required');
 return {openUnits,deadlineUnits:timer0?openUnits:openUnits+9000,maximum,accepted:0};
}
export function inputAllowed({wallUnits,window,countdownUnits=null,horizonMs=null}){
 return !!window&&wallUnits>=window.openUnits&&wallUnits<window.deadlineUnits&&window.accepted<window.maximum&&
 (countdownUnits===null||countdownUnits>0)&&(horizonMs===null||wallUnits<horizonMs*3);
}
export function clockDiagnostics(wallUnits,nativeUnits,countdownUnits=null){return {version:TEMPORAL_POLICY_VERSION,
 wallMs:rational(wallUnits,3),native:rational(nativeUnits,25),residualNative:rational(nativeUnits%25,25),
 countdownMs:countdownUnits===null?null:rational(countdownUnits,3)};}

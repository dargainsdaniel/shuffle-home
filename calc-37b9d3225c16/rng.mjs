/**
 * Local PCG32 XSH-RR, never the private game RNG.
 * Port of pcg-c-basic/pcg_basic.c by Melissa O'Neill, copyright 2014,
 * commit bc39cd76ac3d541e618606bcc6e1e5ba5e5e6aa3.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at https://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * https://www.pcg-random.org/using-pcg-c-basic.html
 * Exact unsigned BigInt arithmetic; two discarded seeding advances.
 * Canonical seed: {initState:16 lowercase hex, initSequence:16 lowercase hex}.
 * Sequence is restricted to 63 bits to reject the reference's selector alias.
 * Zero seeds are legal. No coercion, wall-clock seed, normalization or entropy.
 * Callable rng() and uint32() each consume exactly one delivered word.
 * The callable returns word/2^32 on the finite [0,1) grid. Consumer floor
 * selection retains its tiny grid imbalance for non-power-of-two bounds.
 * No rejection sampling, bound-one optimization, game independence claim,
 * event alignment claim or engine checkpoint is supplied here.
 */
export const RNG_VERSION='pcg32-xsh-rr-u64-float32-v1';
const MASK64=(1n<<64n)-1n, MASK32=(1n<<32n)-1n;
const MULTIPLIER=6364136223846793005n;
const hex=n=>n.toString(16).padStart(16,'0');
const keys=(o,want)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&
 Object.getPrototypeOf(o)===Object.prototype&&
 Object.keys(o).sort().join(',')===[...want].sort().join(',');
function seedPair(seed){
 if(!keys(seed,['initState','initSequence'])||
 !/^[0-9a-f]{16}$/.test(seed.initState)||typeof seed.initState!=='string'||
 !/^[0-7][0-9a-f]{15}$/.test(seed.initSequence)||typeof seed.initSequence!=='string')
 throw new TypeError('Canonical PCG32 seed pair required; sequence must fit 63 bits');
 return {initState:seed.initState,initSequence:seed.initSequence};
}
function advance(state,increment,n){
 // Composition of affine LCG steps, independently checked against iterative
 // arithmetic. The cursor excludes the two seed advances.
 let factor=1n,offset=0n,m=MULTIPLIER,c=increment;
 for(;n>0n;n>>=1n){
  if(n&1n){factor=(factor*m)&MASK64;offset=(offset*m+c)&MASK64;}
  c=((m+1n)*c)&MASK64;m=(m*m)&MASK64;
 }
 return (factor*state+offset)&MASK64;
}
export function createRng(seed,version=RNG_VERSION){
 if(version!==RNG_VERSION)throw new RangeError('Unsupported RNG version');
 const original=seedPair(seed),increment=(BigInt('0x'+original.initSequence)<<1n)|1n;
 const initial=(((increment+BigInt('0x'+original.initState))&MASK64)*MULTIPLIER+increment)&MASK64;
 let state=initial,draws=0n;
 function uint32(){
  if(draws===MASK64)throw new RangeError('RNG delivered-word cursor exhausted');
  const old=state;state=(old*MULTIPLIER+increment)&MASK64;draws++;
  const x=(((old>>18n)^old)>>27n)&MASK32,rot=old>>59n;
  return Number(((x>>rot)|(x<<((-rot)&31n)))&MASK32);
 }
 const rng=()=>uint32()/4294967296;
 rng.uint32=uint32;
 rng.snapshot=()=>({version,seed:{...original},state:hex(state),increment:hex(increment),draws:draws.toString()});
 rng.restore=snapshot=>{
  if(!keys(snapshot,['version','seed','state','increment','draws'])||snapshot.version!==version)
   throw new TypeError('Incompatible RNG snapshot');
  const pair=seedPair(snapshot.seed);
  if(pair.initState!==original.initState||pair.initSequence!==original.initSequence||
   typeof snapshot.state!=='string'||!/^[0-9a-f]{16}$/.test(snapshot.state)||
   snapshot.increment!==hex(increment)||typeof snapshot.draws!=='string'||
   !/^(0|[1-9][0-9]{0,19})$/.test(snapshot.draws))
   throw new TypeError('Invalid RNG snapshot seed/state/increment/cursor');
  const cursor=BigInt(snapshot.draws);
  if(cursor>MASK64||hex(advance(initial,increment,cursor))!==snapshot.state)
   throw new RangeError('RNG snapshot state does not match seed and cursor');
  state=BigInt('0x'+snapshot.state);draws=cursor;return rng;
 };
 rng.clone=()=>createRng(original,version).restore(rng.snapshot());
 Object.defineProperties(rng,{version:{value:version,enumerable:true},
 seed:{value:Object.freeze({...original}),enumerable:true}});
 return Object.freeze(rng);
}

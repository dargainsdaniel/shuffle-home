// Fast deep copy for the engine's plain JSON-like data (Claude, 30 Oct 2026).
// Same result as structuredClone for primitives, arrays and plain objects; anything else
// (Map, Set, Date, typed arrays, class instances, functions, cycles) is delegated to
// structuredClone so its exact behaviour, including thrown errors, is kept.
const OBJ=Object.prototype;
function copy(v,depth){
  if(v===null||typeof v!=='object'){if(typeof v==='function'||typeof v==='symbol')return structuredClone(v);return v;}
  if(depth>200)throw new RangeError('deep');
  if(Array.isArray(v)){
    if(Object.getPrototypeOf(v)!==Array.prototype)return structuredClone(v);
    const n=v.length,out=new Array(n);
    for(let i=0;i<n;i++)if(i in v)out[i]=copy(v[i],depth+1);
    return out;
  }
  const proto=Object.getPrototypeOf(v);
  if(proto!==OBJ&&proto!==null)return structuredClone(v);
  const out={};
  for(const k in v)if(Object.hasOwn(v,k))out[k]=copy(v[k],depth+1);
  return out;
}
export function fastClone(value){
  try{return copy(value,0);}catch(error){if(error instanceof RangeError)return structuredClone(value);throw error;}
}

import {fastClone} from './fastclone.mjs';
/** Source-selected board line model, not a claim of current game/platform parity.
 * Coordinates: indices0..35, row/column0..5. Match lines are maximal runs;
 * intersecting lines remain separate, and must be re-recognized after changes.
 */
import { RULES_VERSION } from './rules/platforms.mjs';
export const MATCH_MODEL_VERSION = 'agm-descriptive-v1';
export class UnsupportedBoardRuleError extends Error {
  constructor(code, path, message = code) { super(message); this.name = 'UnsupportedBoardRuleError'; this.code = code; this.path = path; }
}
export const failBoardRule = (code, path, message) => { throw new UnsupportedBoardRuleError(code, path, message); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
export const iconKey = icon => icon?.kind === 'pokemon' ? `pokemon:${icon.pokemonId}` : icon?.kind;
const validKinds = ['empty','pokemon','rock','block','coin'];
export function assertBoard(board) {
  if (!Array.isArray(board) || board.length !== 36) failBoardRule('board-size','board','A board has exactly36 cells.');
  for (let index = 0; index < 36; index++) {
    const cell = board[index], path = `board.${index}`;
    if (!object(cell) || typeof cell.frozen !== 'boolean' || typeof cell.cloud !== 'boolean' || !object(cell.state)) failBoardRule('cell',path);
    if (cell.icon === null) failBoardRule('unresolved-board-icon',path + '.icon');
    if (!object(cell.icon) || !validKinds.includes(cell.icon.kind) || (cell.icon.kind === 'pokemon' && (typeof cell.icon.pokemonId !== 'string' || !cell.icon.pokemonId.trim()))) failBoardRule('cell-icon',path + '.icon');
    if (cell.icon.kind === 'empty' && cell.frozen) failBoardRule('frozen-empty-unresolved',path + '.frozen');
  }
}
export function assertGeometry(action) {
  if (!object(action) || action.kind !== 'swap' || !Number.isInteger(action.pickup) || !Number.isInteger(action.destination) || action.pickup < 0 || action.pickup > 35 || action.destination < 0 || action.destination > 35 || action.pickup === action.destination) failBoardRule('action-geometry','action');
}
export function assertRuleContext(context) {
  if (context?.rulesVersion !== RULES_VERSION) failBoardRule('unsupported-rules-version','rulesVersion');
  if (!['Mobile','3DS'].includes(context.platform)) failBoardRule('unsupported-platform','platform');
}
export function phaseOf(cell, index) {
  const phase = Object.hasOwn(cell.state,'phase') ? cell.state.phase : 'normal';
  if (!['normal','highlighted','processed','dethawed','falling'].includes(phase)) failBoardRule('icon-phase-unresolved',`board.${index}.state.phase`);
  for (const flag of ['falling','active','claimed']) if (Object.hasOwn(cell.state,flag) && typeof cell.state[flag] !== 'boolean') failBoardRule('icon-state-unresolved',`board.${index}.state.${flag}`);
  return cell.state.falling ? 'falling' : phase;
}
/** State with declared icon semantics. Opaque/future fields remain authored but
 * cannot be interpreted as static movement/recognition state by this model. */
export function assertKnownState(board) {
  const fields=['phase','falling','active','claimed','original','legacyMetal'];
  board.forEach((cell,index)=>{
    phaseOf(cell,index);
    if(Object.keys(cell.state).some(key=>!fields.includes(key))) failBoardRule('cell-state-unresolved',`board.${index}.state`);
    if(Object.hasOwn(cell.state,'original') && typeof cell.state.original!=='boolean') failBoardRule('icon-state-unresolved',`board.${index}.state.original`);
    if(Object.hasOwn(cell.state,'legacyMetal') && (cell.icon.kind!=='block' || !([1,2,3,4,5,'METAL'].includes(cell.state.legacyMetal)))) failBoardRule('block-variant-unresolved',`board.${index}.state.legacyMetal`);
  });
}
export function assertSupports(board, supports) {
  if (!Array.isArray(supports)) failBoardRule('support-roles-required','supports');
  const identities = new Set();
  for (const [index,support] of supports.entries()) {
    if (!object(support)) failBoardRule('support-unresolved',`supports.${index}`);
    if (Object.hasOwn(support,'kind')) {
      if (!['rock','block','coin'].includes(support.kind) || !object(support.state) || Object.keys(support).some(key=>!['kind','state','reference'].includes(key))) failBoardRule('obstacle-support-unresolved',`supports.${index}`);
      const containsUnknown = value => value && typeof value === 'object' && (value.state === 'unknown' || Object.values(value).some(containsUnknown));
      if (containsUnknown(support.state)) failBoardRule('obstacle-state-required',`supports.${index}.state`);
    } else if (typeof support.pokemonId === 'string' && object(support.reference) && support.reference.id === support.pokemonId) identities.add(support.pokemonId);
    else failBoardRule('support-unresolved',`supports.${index}`);
  }
  board.forEach((cell,index)=>{ if(cell.icon.kind === 'pokemon' && !identities.has(cell.icon.pokemonId)) failBoardRule('board-member-required',`board.${index}.icon`); });
}
/** Internal unsorted recognition also serves swap geometry without requiring Mega/damage state. */
export function recognizeMatches(board) {
  assertBoard(board);
  assertKnownState(board);
  board.forEach((cell,index)=>{
    phaseOf(cell,index);
    if(cell.state.active||cell.state.claimed) failBoardRule('match-claims-unresolved',`board.${index}.state`);
  });
  const eligible = board.map((cell,index) => ['pokemon','coin'].includes(cell.icon.kind) && ['normal','highlighted'].includes(phaseOf(cell,index)));
  const result=[];
  for (const orientation of ['horizontal','vertical']) for(let line=0;line<6;line++) {
    let run=[];
    const emit=()=>{ if(run.length>=3) {const first=run[0]; result.push({icon:fastClone(board[first].icon),indices:[...run],length:run.length,orientation,start:{row:Math.floor(first/6),column:first%6}});} run=[]; };
    for(let offset=0;offset<6;offset++) {
      const index=orientation==='horizontal'?line*6+offset:offset*6+line;
      if(!eligible[index]) {emit();continue;}
      if(run.length && iconKey(board[run[0]].icon)!==iconKey(board[index].icon)) emit();
      run.push(index);
    }
    emit();
  }
  return result;
}
/** @returns {Array<{icon:object,indices:number[],length:number,orientation:string,start:object,playerPriority:boolean,mega:boolean,evidence:object}>}
 * context must explicitly choose matchOrder, platform/rulesVersion, resolved
 * evolved Mega ID (null means no evolved Mega) and independent Support records.
 * Unknown required semantics throw UnsupportedBoardRuleError; never empty success.
 * AGM54-60 wins over Java ComboEffect67-83. Pickup fallback is explicitly legacy.
 */
export function orderedMatches(board,action,ruleContext) {
  assertRuleContext(ruleContext);
  if(ruleContext.matchOrder!==MATCH_MODEL_VERSION) failBoardRule('match-order-unresolved','matchOrder');
  if(!Object.hasOwn(ruleContext,'megaPokemonId') || (ruleContext.megaPokemonId!==null && (typeof ruleContext.megaPokemonId!=='string' || !ruleContext.megaPokemonId.trim()))) failBoardRule('mega-state-required','megaPokemonId');
  if(action!==null && action!==undefined) assertGeometry(action);
  assertBoard(board); assertSupports(board,ruleContext.supports);
  if(ruleContext.megaPokemonId!==null && !ruleContext.supports.some(support=>support.pokemonId===ruleContext.megaPokemonId)) failBoardRule('mega-member-required','megaPokemonId');
  const result=recognizeMatches(board);
  const destinationFirst=action && result.some(match=>match.indices.includes(action.destination));
  const priorityIndex=action?(destinationFirst?action.destination:action.pickup):null;
  for(const match of result) {
    match.playerPriority=priorityIndex!==null && match.indices.includes(priorityIndex);
    match.mega=match.icon.kind==='pokemon' && match.icon.pokemonId===ruleContext.megaPokemonId;
    match.evidence={kind:'attributed-source-model',model:MATCH_MODEL_VERSION,source:'advanced-game-mechanics',lines:'37-60',observed:false,pickupFallback:'legacy SimulationTask228-236'};
  }
  for(const a of result) for(const b of result) if(a.playerPriority===b.playerPriority && (a.icon.kind==='coin')!==(b.icon.kind==='coin')) failBoardRule('coin-priority-unresolved','board','AGM does not order coin versus Pokemon within this priority group.');
  result.sort((a,b)=>Number(b.playerPriority)-Number(a.playerPriority)||Number(a.mega)-Number(b.mega)||b.length-a.length||Number(a.orientation==='vertical')-Number(b.orientation==='vertical')||a.start.row-b.start.row||a.start.column-b.start.column);
  return result;
}
export const MATCH_CAPABILITIES = Object.freeze(['Mobile','3DS'].map(platform=>Object.freeze({ruleId:'@phase/match-priority',platform,rulesVersion:RULES_VERSION,modelVersion:MATCH_MODEL_VERSION,handler:orderedMatches,evidence:'AGM37-60; no observed parity',scope:'ordered-static-lines',wholeActionComplete:false})));

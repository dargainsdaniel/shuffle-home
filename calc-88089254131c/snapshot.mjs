import {fastClone} from './fastclone.mjs';
import { SCHEMA_VERSION, validateDraft } from './schema.mjs';

/**
 * Read-only adapter contract (caller supplies versions, ID and clock):
 * referenceView = { dataVersion:string, rulesVersion:string,
 *   pokemonReferences:{[effectiveId]:{id,name,type,skills:string[],levelCap,rmlCap,msuCap,...}},
 *   catalogMegas:{[baseName]:{name,type,msuCap,icons,power,line,...}[]} }
 * Use effective app `pokemonReferences` AFTER the app-core catalog merge. Raw
 * collection-catalog IDs are insufficient (Gengar is `gen` in the current app).
 * Mega names are exact source keys, not captured Pokémon/form IDs.
 * personalView = {pokemon:{id,level,rml,skill,skills:{[skillName]:SL},msu,
 *   msuByMega?:{[exactMegaName]:MSU},...}[]}; values are read only.
 *
 * entry = {id,now,name?,caller?,sources?,assumptions?,platform?:'Mobile'|'3DS',
 *   mode?:'moves'|'timed',stage?:{kind,id,platform?,battleLevel?},
 *   team?:{members:(string|null)[],mega?:{slot,name},supportCount?:ValueState,
 *     defaultSupports?:({slot,pokemonId:string}|{slot,member:Support|null|{state:'unknown'}})[],
 *     nonSupports?:string[],fifthSupport?:ValueState},
 *   board?,battle?,continuation?,skillHistory?,analysis?,rules?}
 * No timestamp/ID is generated here: entry.now and entry.id make the function
 * deterministic and usable in Worker/Node. Stage adapters supply ONLY exact
 * structured facts from the selected platform/EB level; images are not rules.
 * Optional domain objects are partial explicit overrides and are provenance-logged.
 * Existing default entry {slot,pokemonId} and known fifth value:string still
 * resolve raw effective Pokémon IDs into Members. Explicit obstacle entries are
 * default {slot,member:{kind:'rock'|'block'|'coin',state:{},reference?:{...}}} or
 * fifth {state:'known',value:{kind:'rock'|'block'|'coin',state:{},reference?:{...}}}.
 * A default entry must use exactly one of pokemonId/member, never both. Explicit
 * Support records are copied without inventing Pokémon attributes. Obstacle
 * state:{} means no declared role parameters, not engine-ready mechanics; no
 * missing lifetime/counter is supplied. Unknown nested state remains unresolved.
 * Source literals/provenance are preserved and never parsed as a slot/fifth-role
 * selection algorithm. Personal team.members remain raw Pokémon IDs/null/vacancy.
 * Missing personal fields use the established level/SL1 and RML/MSU0 minima;
 * explicit invalid values are retained for validation. A chosen active skill is
 * never replaced just because its own SL entry is absent. Unknown identity has
 * no reference-backed minima. Explicit Calc edits can retain tagged unknowns.
 */
const unknown = () => ({ state: 'unknown' });
const na = () => ({ state: 'not-applicable' });
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const clone = value => fastClone(value);
const field = (row, key, fallback) => row && Object.hasOwn(row, key) && row[key] !== undefined ? row[key] : fallback;

function merge(base, patch) {
  if (!object(base) || !object(patch) || Object.hasOwn(patch, 'state')) return clone(patch);
  const result = clone(base);
  for (const [key, value] of Object.entries(patch)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new TypeError('Unsafe document key.');
    result[key] = Object.hasOwn(result, key) ? merge(result[key], value) : clone(value);
  }
  return result;
}

function memberSnapshot(id, referenceView, personalView) {
  if (id === null || id === undefined || id === '') return null;
  if (typeof id !== 'string') throw new TypeError('Personal team members require raw Pokémon IDs, not obstacle records.');
  if (id === '__empty__') return '__empty__';
  const ref = Object.hasOwn(referenceView.pokemonReferences, id) ? referenceView.pokemonReferences[id] : null;
  if (!ref) return { pokemonId: id, level: unknown(), rml: unknown(), activeSkill: { id: unknown(), sl: unknown() }, msuByMega: {}, reference: null, origin: 'unresolved' };
  const megas = clone(referenceView.catalogMegas[ref.name] || []);
  const personal = personalView.pokemon.find(mon => mon.id === id);
  const skills = ref.skills;
  const skill = field(personal, 'skill', skills[0]);
  const msuByMega = {};
  for (const mega of megas) msuByMega[mega.name] = clone(personal
    ? (megas.length > 1 ? field(personal.msuByMega, mega.name, 0) : field(personal, 'msu', 0)) : 0);
  return { pokemonId: id, name: ref.name, type: ref.type,
    level: clone(field(personal, 'level', 1)), rml: clone(field(personal, 'rml', 0)),
    activeSkill: { id: clone(skill), sl: clone(field(personal?.skills, skill, 1)) },
    msuByMega, reference: { ...clone(ref), megas }, origin: personal ? 'collection' : 'minimum' };
}

function supportSnapshot(value, referenceView, personalView) {
  return typeof value === 'string' ? memberSnapshot(value, referenceView, personalView) : clone(value);
}

function defaultSupportSnapshot(row, referenceView, personalView) {
  if (!object(row) || Object.hasOwn(row, 'pokemonId') === Object.hasOwn(row, 'member')) throw new TypeError('A default support entry must use exactly one unambiguous pokemonId/member form.');
  return { slot: row.slot, member: Object.hasOwn(row, 'pokemonId')
    ? memberSnapshot(row.pokemonId, referenceView, personalView)
    : supportSnapshot(row.member, referenceView, personalView) };
}

function leaves(value, prefix = '') {
  if (!object(value) || Object.hasOwn(value, 'state') || Object.keys(value).length === 0) return [{ path: prefix, value: clone(value) }];
  return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix ? `${prefix}.${key}` : key));
}

/** Make an independent recoverable Scenario; never reads/writes personal storage. @returns {import('./schema.mjs').Scenario} */
export function snapshotEntry(entry, referenceView, personalView = { pokemon: [] }) {
  if (!object(entry) || typeof entry.id !== 'string' || !entry.id.trim() || typeof entry.now !== 'string' || !Number.isFinite(Date.parse(entry.now))) throw new TypeError('Entry requires stable id and valid now timestamp.');
  if (!object(referenceView?.pokemonReferences) || !object(referenceView?.catalogMegas) || typeof referenceView.dataVersion !== 'string' || typeof referenceView.rulesVersion !== 'string' || !Array.isArray(personalView?.pokemon)) throw new TypeError('Use the documented read-only referenceView and personalView adapters.');
  const sourceTeam = entry.team || {};
  if (sourceTeam.members !== undefined && (!Array.isArray(sourceTeam.members) || sourceTeam.members.length > 4)) throw new TypeError('Entry team uses at most four editor slots.');
  const members = Array.from({ length: 4 }, (_, slot) => memberSnapshot(sourceTeam.members?.[slot], referenceView, personalView));
  let mega = null;
  if (sourceTeam.mega) {
    const { slot, name } = sourceTeam.mega, mon = members[slot];
    const reference = mon?.reference?.megas.find(row => row.name === name) || null;
    mega = { slot, name, msu: clone(mon?.msuByMega?.[name] ?? unknown()), preEvolutionType: mon?.type ?? unknown(), type: reference?.type ?? unknown(), reference: clone(reference) };
  }
  const scenario = {
    schemaVersion: SCHEMA_VERSION, id: entry.id, name: entry.name ?? '', createdAt: entry.now, updatedAt: entry.now, revision: 1,
    provenance: { caller: clone(entry.caller || { kind: 'custom' }), sources: clone(entry.sources || []), dataVersion: referenceView.dataVersion, assumptions: clone(entry.assumptions || []), overrides: [], refreshes: [] },
    rules: { platform: entry.platform ?? entry.stage?.platform ?? 'Mobile', rulesVersion: referenceView.rulesVersion, mode: entry.mode ?? 'moves', items: [] },
    board: Array.from({ length: 36 }, () => ({ icon: null, frozen: false, cloud: false, state: {} })),
    team: { members, supportCount: clone(sourceTeam.supportCount ?? unknown()), mega,
      defaultSupports: (sourceTeam.defaultSupports || []).map(row => defaultSupportSnapshot(row, referenceView, personalView)),
      nonSupports: (sourceTeam.nonSupports || []).map(id => memberSnapshot(id, referenceView, personalView)),
      fifthSupport: sourceTeam.fifthSupport?.state === 'known' ? { state: 'known', value: supportSnapshot(sourceTeam.fifthSupport.value, referenceView, personalView) } : clone(sourceTeam.fifthSupport ?? unknown()) },
    battle: { opponentType: unknown(), hpBar: unknown(), remainingHP: unknown(), remainingMoves: unknown(), remainingTimeMs: na(), status: { kind: 'unknown' }, disruptionState: unknown(),
      mega: mega ? { state: 'unknown', stone: unknown(), gauge: unknown(), evolved: unknown() } : na() },
    continuation: { skyfall: { kind: 'unknown' }, disruptions: { kind: 'unknown' } },
    skillHistory: { state: 'unknown' }, analysis: { horizon: 'complete-action', windowMs: na(), candidates: [], resultsState: 'none' }
  };
  if (entry.stage) scenario.provenance.caller.stage = clone(entry.stage);
  if (scenario.rules.mode === 'timed') { scenario.battle.remainingMoves = na(); scenario.battle.remainingTimeMs = unknown(); scenario.analysis.windowMs = unknown(); }
  for (const domain of ['rules', 'board', 'battle', 'continuation', 'skillHistory', 'analysis']) if (entry[domain] !== undefined) {
    scenario[domain] = merge(scenario[domain], entry[domain]);
    scenario.provenance.overrides.push(...leaves(entry[domain], domain).map(row => ({ ...row, origin: 'entry' })));
  }
  return scenario;
}

/**
 * Revise a supported scenario with detached domain patches; arrays replace whole
 * arrays, plain objects merge, tagged states replace atomically. Identity fields
 * are immutable. Supply patch.updatedAt from the caller clock (otherwise unchanged).
 * Historical results remain attached but stale; Worker cancellation is the caller's
 * responsibility using the returned revision, never an effect of this pure function.
 * An approved refresh supplies patch.refresh={source:'collection',changes:[{path,before,after}]}.
 * It records the caller's preview; this function never fetches Collection itself.
 * @returns {import('./schema.mjs').Scenario}
 */
export function reviseScenario(scenario, patch) {
  if (scenario?.schemaVersion !== SCHEMA_VERSION) throw new TypeError('Unsupported scenario version; preserve unchanged.');
  if (!object(patch)) throw new TypeError('Patch must be a plain object.');
  for (const key of ['id', 'createdAt', 'revision', 'schemaVersion']) if (Object.hasOwn(patch, key)) throw new TypeError(`Scenario identity field ${key} is immutable.`);
  const { refresh, ...edits } = patch;
  const result = merge(scenario, edits);
  result.revision = scenario.revision + 1;
  result.analysis.resultsState = 'stale'; result.analysis.invalidatedRevision = scenario.revision;
  result.provenance.overrides ??= [];
  result.provenance.overrides.push(...leaves(edits).filter(row => row.path !== 'updatedAt').map(row => ({ ...row, origin: refresh ? 'collection-refresh' : 'manual', revision: result.revision })));
  if (refresh !== undefined) {
    if (!object(refresh) || refresh.source !== 'collection' || !Array.isArray(refresh.changes)) throw new TypeError('A Collection refresh requires its explicit previewed changes.');
    result.provenance.refreshes ??= [];
    result.provenance.refreshes.push({ source: 'collection', fromRevision: scenario.revision, toRevision: result.revision, at: result.updatedAt, changes: clone(refresh.changes) });
  }
  const validation = validateDraft(result);
  if (!validation.ok) {
    const error = new TypeError('Patch creates an invalid document; original scenario is unchanged.'); error.issues = validation.issues; throw error;
  }
  return result;
}

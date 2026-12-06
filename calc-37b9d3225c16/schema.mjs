/**
 * Pure Calc document contract. No DOM, storage, catalog globals or engine calls.
 *
 * @typedef {{state:'unknown'}|{state:'not-applicable'}|{state:'known',value:any}} ValueState
 * Missing optional numeric input is recoverable in drafts; it is never coerced to 0.
 * Known numbers are finite, nonnegative integers (level/SL are positive integers).
 * @typedef {{path:string,code:string,message:string}} ValidationIssue
 * @typedef {{ok:boolean,supported:boolean,issues:ValidationIssue[]}} Validation
 * @typedef {{icon:null|{kind:'empty'|'pokemon'|'rock'|'block'|'coin',pokemonId?:string},frozen:boolean,cloud:boolean,state:object}} Cell
 * null icon is unpainted/unresolved; {kind:'empty'} is an intentional blank cell.
 * Neither is a team slot: team null is unresolved; '__empty__' is deliberate vacancy.
 * @typedef {{pokemonId:string,name?:string,type?:string,level:number|{state:'unknown'},rml:number|{state:'unknown'},activeSkill:object,msuByMega:object,reference:object|null}} Member
 * reference is an independent effective pokemonReferences row plus `megas`.
 * @typedef {{kind:'rock'|'block'|'coin',state:object,reference?:object}} ObstacleSupport
 * @typedef {Member|ObstacleSupport} Support
 * Only defaultSupports[].member and a known fifthSupport.value accept this union.
 * Personal team.members and nonSupports stay Pokémon Members. An unresolved
 * default role may be null or {state:'unknown'} in a recoverable draft.
 * Obstacle state:{} declares identity with no role parameters; it is structurally
 * resolved, not proof of sufficient mechanic state. Nested tagged unknowns block
 * analysis. No lifetime/counter defaults or source-list role ordering are inferred.
 * @typedef {{kind:'swap',pickup:number,destination:number,taps:object[],waits:object[],elapsedMs:number}} Action
 * taps: {atMs,target} where target is an index or index array (geometry is engine-owned).
 * waits: {atMs,durationMs}. Each list is time-ordered; times are relative to action start.
 * @typedef {{schemaVersion:number,id:string,name:string,createdAt:string,updatedAt:string,revision:number,provenance:object,rules:object,board:Cell[],team:object,battle:object,continuation:object,skillHistory:object,analysis:object}} Scenario
 * @typedef {{requestId:string,scenarioId:string,revision:number,engineVersion:string,rulesVersion:string,dataVersion:string}} JobIdentity
 * @typedef {{status:'complete'|'incomplete',reason?:string,inputRevision:number,versions:object,action:Action,trace:object[],metrics:object,endingBoard:Cell[],terminal:object}} AnalysisResult
 * @typedef {{schemaVersion:number,repositoryRevision:number,draft:Scenario|null,namedScenarios:Scenario[]}} RepositorySnapshot
 *
 * validateAnalysis establishes document/action readiness only. Source-backed rule
 * coverage, icon eligibility, Mega geometry and phase transitions remain engine
 * responsibilities; `ok` never establishes a completed simulation.
 */
export const SCHEMA_VERSION = 1;

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const text = value => typeof value === 'string' && value.trim().length > 0;
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
const known = value => object(value) && value.state === 'known';
const unresolved = value => value === undefined || (object(value) && value.state === 'unknown');
const applicable = value => object(value) && value.state === 'not-applicable';
const at = (path, key) => `${path}.${key}`;
const obstacleKinds = ['rock', 'block', 'coin'];

// Copied local facts must agree whenever both are resolved. Missing/unknown
// editor fields remain recoverable, without depending on shared object identity.
function coherentCopy(copy, source) {
  if (unresolved(copy)) return copy === undefined || !Object.hasOwn(copy, 'value');
  if (unresolved(source)) return true;
  if (Array.isArray(copy) || Array.isArray(source)) return Array.isArray(copy) && Array.isArray(source) && copy.length === source.length && copy.every((value, index) => coherentCopy(value, source[index]));
  if (object(copy) && object(source)) return Object.entries(copy).every(([key, value]) => Object.hasOwn(source, key) && coherentCopy(value, source[key]));
  return copy === source;
}

function resolvedCopy(copy, source) {
  if (unresolved(copy) || unresolved(source)) return false;
  if (Array.isArray(source)) return Array.isArray(copy) && copy.length === source.length && source.every((value, index) => resolvedCopy(copy[index], value));
  if (object(source)) return object(copy) && Object.entries(source).every(([key, value]) => Object.hasOwn(copy, key) && resolvedCopy(copy[key], value));
  return copy === source;
}

function jsonSafe(value, path, add, ancestors = new Set()) {
  if (value === null || ['string', 'boolean'].includes(typeof value)) return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (typeof value !== 'object' || (!Array.isArray(value) && !object(value)) || ancestors.has(value)) {
    add(path, 'json-value', 'Use finite, acyclic JSON values for recoverable documents.'); return;
  }
  ancestors.add(value);
  for (const [key, child] of Array.isArray(value) ? value.entries() : Object.entries(value)) jsonSafe(child, at(path, key), add, ancestors);
  ancestors.delete(value);
}

function tagged(value, path, add, predicate = integer) {
  if (value === undefined) return; // Incomplete editor input is recoverable.
  if (!object(value) || !['unknown', 'known', 'not-applicable'].includes(value.state) ||
      (value.state === 'known' ? !predicate(value.value) : Object.hasOwn(value, 'value'))) {
    add(path, 'value-state', 'Use an explicit known value, unknown or not-applicable state.');
  }
}

function attribute(value, path, add, minimum, maximum, code) {
  if (value === undefined) return;
  if (object(value) && value.state === 'unknown') { tagged(value, path, add); return; }
  if (!integer(value, minimum, maximum)) add(path, code, 'Attribute is outside the selected reference limits.');
}

function checkMember(mon, path, add) {
  if (!object(mon) || !text(mon.pokemonId)) { add(path, 'member', 'A member needs its exact effective Pokémon/form ID.'); return; }
  if (mon.reference === null) return; // Unknown IDs remain recoverable, never minimum-backed.
  const ref = mon.reference;
  if (!object(ref) || ref.id !== mon.pokemonId || !Array.isArray(ref.skills) || !Array.isArray(ref.megas) ||
      !ref.skills.length || !ref.skills.every(text) || !ref.megas.every(row => object(row) && text(row.name) && text(row.type) && integer(row.msuCap)) ||
      !text(ref.name) || !text(ref.type) || mon.name !== ref.name || mon.type !== ref.type ||
      !integer(ref.levelCap, 1) || !integer(ref.rmlCap) || ref.rmlCap >= ref.levelCap) {
    add(at(path, 'reference'), 'member-reference', 'Keep an independent reference row with exact identity, skills, limits and Megas.'); return;
  }
  attribute(mon.level, at(path, 'level'), add, 1, ref.levelCap, 'level-limit');
  attribute(mon.rml, at(path, 'rml'), add, 0, ref.rmlCap, 'rml-limit');
  if (integer(mon.level, 1) && integer(mon.rml) && mon.level > ref.levelCap - ref.rmlCap + mon.rml) {
    add(at(path, 'level'), 'level-rml', 'Level exceeds the base level capacity plus applied RML; neither value is increased.');
  }
  if (!object(mon.activeSkill)) add(at(path, 'activeSkill'), 'skill-reference', 'Record the active skill and its own SL.');
  else {
    if (object(mon.activeSkill.id) && mon.activeSkill.id.state === 'unknown') tagged(mon.activeSkill.id, at(path, 'activeSkill.id'), add, text);
    else if (mon.activeSkill.id !== undefined && !ref.skills.includes(mon.activeSkill.id)) add(at(path, 'activeSkill.id'), 'skill-reference', 'The active skill must belong to this reference.');
    attribute(mon.activeSkill.sl, at(path, 'activeSkill.sl'), add, 1, 5, 'skill-level');
  }
  if (!object(mon.msuByMega)) { add(at(path, 'msuByMega'), 'msu-map', 'MSU is keyed by exact Mega name.'); return; }
  for (const [name, value] of Object.entries(mon.msuByMega)) {
    const mega = ref.megas.find(row => row.name === name);
    if (!mega || !integer(mega.msuCap)) add(at(path, `msuByMega.${name}`), 'mega-reference', 'MSU needs a Mega belonging to this base Pokémon.');
    else attribute(value, at(path, `msuByMega.${name}`), add, 0, mega.msuCap, 'msu-limit');
  }
}

function checkRoleState(value, path, add, seen = new Set()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  if (['unknown', 'known', 'not-applicable'].includes(value.state) &&
      (value.state === 'known' ? !Object.hasOwn(value, 'value') : Object.hasOwn(value, 'value'))) add(path, 'value-state', 'Role state tags must retain known values separately from unknown/not-applicable.');
  for (const [key, child] of Object.entries(value)) checkRoleState(child, at(path, key), add, seen);
}

function obstacleSupportShape(support) {
  return object(support) && obstacleKinds.includes(support.kind) && object(support.state) &&
    Object.keys(support).every(key => ['kind', 'state', 'reference'].includes(key)) &&
    (!Object.hasOwn(support, 'reference') || object(support.reference));
}

function checkSupport(support, path, add) {
  // An explicit kind discriminates an obstacle before a whole-role unknown tag.
  if (object(support) && Object.hasOwn(support, 'kind')) {
    if (!obstacleSupportShape(support)) add(path, 'obstacle-support', 'An obstacle support has explicit rock/block/coin kind, state object and optional source reference, without Pokémon attributes.');
    else checkRoleState(support.state, at(path, 'state'), add);
    return;
  }
  if (support === null || unresolved(support)) {
    if (object(support)) tagged(support, path, add);
    return;
  }
  checkMember(support, path, add);
}

function hasUnknownRoleState(value) {
  if (value === null || typeof value !== 'object') return false;
  return value.state === 'unknown' || Object.values(value).some(hasUnknownRoleState);
}

/** Validate recoverable document structure and reference limits without requiring readiness. @returns {Validation} */
export function validateDraft(value) {
  const issues = [];
  const add = (path, code, message) => issues.push({ path, code, message });
  if (!object(value)) return { ok: false, supported: false, issues: [{ path: '', code: 'scenario', message: 'A scenario must be a plain document.' }] };
  if (value.schemaVersion !== SCHEMA_VERSION) return { ok: false, supported: false, issues: [{ path: 'schemaVersion', code: 'unsupported-schema-version', message: 'Preserve and export this document unchanged; its schema is unsupported.' }] };
  jsonSafe(value, '', add);
  const safeJSON = issues.length === 0;
  for (const key of ['id', 'createdAt', 'updatedAt']) if (!text(value[key])) add(key, 'identity', 'Stable identity and timestamps are required.');
  for (const key of ['createdAt', 'updatedAt']) if (text(value[key]) && !Number.isFinite(Date.parse(value[key]))) add(key, 'timestamp', 'Use a valid timestamp.');
  if (!integer(value.revision, 1)) add('revision', 'revision', 'Revision must be a positive integer.');
  if (typeof value.name !== 'string') add('name', 'name', 'Name must be a string; an unnamed draft uses an empty string.');
  for (const key of ['provenance', 'rules', 'team', 'battle', 'continuation', 'skillHistory', 'analysis']) if (!object(value[key])) add(key, 'domain', 'Keep the scenario domain as a plain object.');
  if (object(value.provenance)) {
    if (!object(value.provenance.caller) || !Array.isArray(value.provenance.sources) || !Array.isArray(value.provenance.assumptions) || !Array.isArray(value.provenance.overrides) || !text(value.provenance.dataVersion)) add('provenance', 'provenance', 'Keep caller, sources, data version, assumptions and manual overrides.');
    const stage = value.provenance.caller?.stage;
    if (stage !== undefined) {
      if (!object(stage) || !['Main', 'Expert', 'UX', 'EB', 'Event', 'Competition', 'Custom'].includes(stage.kind) || !text(stage.id)) add('provenance.caller.stage', 'stage-context', 'Keep exact stage kind and ID; UX and EB are distinct contexts.');
      else {
        if (stage.platform !== undefined && stage.platform !== value.rules?.platform) add('provenance.caller.stage.platform', 'stage-platform', 'Stage and scenario platforms must agree.');
        if (stage.battleLevel !== undefined && !integer(stage.battleLevel, 1)) add('provenance.caller.stage.battleLevel', 'eb-level', 'Escalation battle level must be an exact positive integer.');
      }
    }
  }
  if (object(value.rules)) {
    if (!['Mobile', '3DS'].includes(value.rules.platform)) add('rules.platform', 'platform', 'Choose typed Mobile or 3DS.');
    if (!['moves', 'timed'].includes(value.rules.mode)) add('rules.mode', 'mode', 'Choose moves or timed mode.');
    if (!text(value.rules.rulesVersion) || !Array.isArray(value.rules.items)) add('rules', 'rules-context', 'Pin the rules version and explicit item list.');
  }
  if (!Array.isArray(value.board) || value.board.length !== 36) add('board', 'board-size', 'A board has exactly 36 ordered cells.');
  if (Array.isArray(value.board)) value.board.forEach((cell, index) => {
    const path = `board.${index}`;
    if (!object(cell) || typeof cell.frozen !== 'boolean' || typeof cell.cloud !== 'boolean' || !object(cell.state)) { add(path, 'cell', 'A cell keeps independent icon, frozen/cloud layers and state.'); return; }
    if (cell.icon !== null && (!object(cell.icon) || !['empty', 'pokemon', 'rock', 'block', 'coin'].includes(cell.icon.kind) || (cell.icon.kind === 'pokemon' && !text(cell.icon.pokemonId)))) add(at(path, 'icon'), 'cell-icon', 'Use an explicit icon kind and exact Pokémon ID.');
  });
  if (object(value.team)) {
    tagged(value.team.supportCount, 'team.supportCount', add, count => [3, 4].includes(count));
    if (!Array.isArray(value.team.members) || value.team.members.length !== 4) add('team.members', 'team-slots', 'Preserve four editor slots, even for three-support contexts.');
    if (Array.isArray(value.team.members)) value.team.members.forEach((mon, slot) => { if (mon !== null && mon !== '__empty__') checkMember(mon, `team.members.${slot}`, add); });
    if (!Array.isArray(value.team.defaultSupports) || !Array.isArray(value.team.nonSupports)) add('team', 'support-config', 'Keep explicit default-support and non-support lists.');
    if (Array.isArray(value.team.defaultSupports)) {
      const occupied = new Set();
      value.team.defaultSupports.forEach((row, index) => {
        if (!object(row) || !integer(row.slot, 0, 3) || occupied.has(row.slot)) { add(`team.defaultSupports.${index}`, 'default-support-slot', 'Default-support slots must be unique and between 0 and 3.'); return; }
        occupied.add(row.slot); checkSupport(row.member, `team.defaultSupports.${index}.member`, add);
      });
    }
    if (Array.isArray(value.team.nonSupports)) value.team.nonSupports.forEach((mon, index) => checkMember(mon, `team.nonSupports.${index}`, add));
    tagged(value.team.fifthSupport, 'team.fifthSupport', add, mon => object(mon));
    if (known(value.team.fifthSupport)) checkSupport(value.team.fifthSupport.value, 'team.fifthSupport.value', add);
    if (safeJSON && value.team.mega !== null && value.team.mega !== undefined) {
      const mega = value.team.mega, mon = value.team.members?.[mega?.slot];
      if (!object(mega) || !integer(mega.slot, 0, 3) || !text(mega.name)) add('team.mega', 'mega-selection', 'A selected Mega needs exact slot and name.');
      else {
        const reference = Array.isArray(mon?.reference?.megas) ? mon.reference.megas.find(row => object(row) && row.name === mega.name) : null;
        if (reference) {
          attribute(mega.msu, 'team.mega.msu', add, 0, reference.msuCap, 'msu-limit');
          if (!coherentCopy(mega.msu, mon.msuByMega?.[mega.name]) || !coherentCopy(mega.type, reference.type) ||
              !coherentCopy(mega.preEvolutionType, mon.type) || (mega.reference !== null && !coherentCopy(mega.reference, reference))) add('team.mega', 'mega-selection', 'Known selected Mega metadata and MSU must agree with the exact parent variant snapshot.');
        } else if (mega.reference !== null && !unresolved(mega.reference)) add('team.mega', 'mega-selection', 'Resolve the selected Mega through its exact parent variant.');
      }
    }
  }
  if (object(value.battle)) {
    const battle = value.battle;
    tagged(battle.hpBar, 'battle.hpBar', add, flag => typeof flag === 'boolean');
    tagged(battle.opponentType, 'battle.opponentType', add, text);
    for (const field of ['remainingHP', 'remainingMoves', 'remainingTimeMs']) tagged(battle[field], at('battle', field), add);
    if (known(battle.hpBar) && battle.hpBar.value === false && battle.remainingHP !== undefined && !unresolved(battle.remainingHP) && !applicable(battle.remainingHP)) add('battle.remainingHP', 'hp-not-applicable', 'A stage without an HP bar has not-applicable HP, never HP=0.');
    if (battle.status !== undefined) {
      if (!object(battle.status) || !text(battle.status.kind)) add('battle.status', 'status', 'Use an explicit status kind.');
      else tagged(battle.status.duration, 'battle.status.duration', add);
    }
    if (battle.disruptionState !== undefined && (!object(battle.disruptionState) || !['known', 'unknown'].includes(battle.disruptionState.state) ||
        (battle.disruptionState.state === 'known' && (!Array.isArray(battle.disruptionState.counters) || !(integer(battle.disruptionState.phase) || text(battle.disruptionState.phase)))))) add('battle.disruptionState', 'disruption-state', 'Known disruption state needs explicit counters and phase.');
    if (battle.mega !== undefined) {
      if (!object(battle.mega) || !['unknown', 'known', 'not-applicable'].includes(battle.mega.state)) add('battle.mega', 'mega-state', 'Keep explicit Mega battle state.');
      else {
        tagged(battle.mega.stone, 'battle.mega.stone', add, flag => typeof flag === 'boolean');
        tagged(battle.mega.gauge, 'battle.mega.gauge', add);
        if (battle.mega.state === 'known' && battle.mega.evolved !== undefined && typeof battle.mega.evolved !== 'boolean') add('battle.mega.evolved', 'mega-state', 'Known evolution state is a boolean.');
      }
    }
  }
  if (object(value.analysis)) {
    if (value.analysis.horizon !== 'complete-action') add('analysis.horizon', 'horizon', 'This contract compares one complete action.');
    tagged(value.analysis.windowMs, 'analysis.windowMs', add, time => integer(time, 1));
    if (!Array.isArray(value.analysis.candidates)) add('analysis.candidates', 'candidates', 'Keep the action candidate list.');
  }
  return { ok: issues.length === 0, supported: true, issues };
}

/** Validate readiness without modifying inputs; rule coverage/legality remains engine-owned. @returns {Validation} */
export function validateAnalysis(scenario, action) {
  const draft = validateDraft(scenario);
  if (!draft.ok) return draft;
  const issues = [];
  const add = (path, code, message) => issues.push({ path, code, message });
  const requireKnown = (value, path, code) => { if (!known(value)) add(path, code, 'Resolve this input explicitly before analysis.'); };
  const requireMember = (mon, path) => {
    if (!object(mon) || !object(mon.reference)) { add(path, 'unresolved-support', 'Resolve the Pokémon/form and its reference.'); return false; }
    let ready = true;
    if (!integer(mon.level, 1) || !integer(mon.rml) || !text(mon.activeSkill?.id) || !integer(mon.activeSkill?.sl, 1, 5)) { add(path, 'member-attributes-required', 'Resolve level, RML and the active skill SL.'); ready = false; }
    for (const mega of mon.reference.megas) if (!integer(mon.msuByMega[mega.name])) { add(at(path, `msuByMega.${mega.name}`), 'msu-required', 'Resolve the applied MSU for each Mega variant.'); ready = false; }
    return ready;
  };
  const requireSupport = (support, path) => {
    if (object(support) && Object.hasOwn(support, 'kind')) {
      if (!obstacleSupportShape(support)) { add(path, 'obstacle-support', 'Resolve the explicit obstacle record shape before analysis.'); return false; }
      if (hasUnknownRoleState(support.state)) { add(at(path, 'state'), 'obstacle-state-required', 'Resolve the declared obstacle role state before analysis.'); return false; }
      return true;
    }
    return requireMember(support, path);
  };
  scenario.board.forEach((cell, index) => {
    if (cell.icon === null) add(`board.${index}.icon`, 'unresolved-cell', 'Paint this starting cell before analysis.');
    else if (cell.icon.kind === 'empty' && scenario.analysis.allowEmptyStartingCells !== true) add(`board.${index}.icon`, 'empty-starting-cell', 'The starting board contains an empty cell; a supported custom starting-state rule is required.');
  });
  requireKnown(scenario.team.supportCount, 'team.supportCount', 'support-count-required');
  const effectiveDefaultSupports = [];
  if (known(scenario.team.supportCount)) for (let slot = 0; slot < scenario.team.supportCount.value; slot++) {
    const mon = scenario.team.members[slot];
    if (mon === '__empty__') {
      const fallback = scenario.team.defaultSupports.find(row => row.slot === slot);
      if (!fallback) add(`team.members.${slot}`, 'default-support-required', 'Resolve the default support for this deliberately vacant slot.');
      else if (requireSupport(fallback.member, `team.defaultSupports.${slot}.member`)) effectiveDefaultSupports.push(fallback.member);
    } else requireMember(mon, `team.members.${slot}`);
  }
  for (const [index, mon] of scenario.team.nonSupports.entries()) requireMember(mon, `team.nonSupports.${index}`);
  if (known(scenario.team.fifthSupport)) requireSupport(scenario.team.fifthSupport.value, 'team.fifthSupport.value');
  else if (!applicable(scenario.team.fifthSupport)) add('team.fifthSupport', 'fifth-support-required', 'Resolve fifth-support identity or declare it not applicable.');
  const configuredMembers = [
    ...scenario.team.members.slice(0, known(scenario.team.supportCount) ? scenario.team.supportCount.value : 4),
    ...effectiveDefaultSupports, ...scenario.team.nonSupports,
    ...(known(scenario.team.fifthSupport) ? [scenario.team.fifthSupport.value] : [])
  ];
  scenario.board.forEach((cell, index) => {
    if (cell.icon?.kind === 'pokemon' && !configuredMembers.some(mon => object(mon) && mon.pokemonId === cell.icon.pokemonId && object(mon.reference))) add(`board.${index}.icon`, 'board-member-required', 'Resolve this board Pokémon through explicit support/non-support configuration.');
  });
  const battle = scenario.battle;
  requireKnown(battle.opponentType, 'battle.opponentType', 'opponent-type-required');
  requireKnown(battle.hpBar, 'battle.hpBar', 'hp-bar-required');
  if (known(battle.hpBar) && battle.hpBar.value) requireKnown(battle.remainingHP, 'battle.remainingHP', 'hp-required');
  if (known(battle.hpBar) && !battle.hpBar.value && !applicable(battle.remainingHP)) add('battle.remainingHP', 'hp-not-applicable', 'Record HP as not-applicable for a stage with no HP bar.');
  if (scenario.rules.mode === 'moves') requireKnown(battle.remainingMoves, 'battle.remainingMoves', 'moves-required');
  else {
    requireKnown(battle.remainingTimeMs, 'battle.remainingTimeMs', 'time-required');
    requireKnown(scenario.analysis.windowMs, 'analysis.windowMs', 'horizon-required');
  }
  if (!object(battle.status) || !text(battle.status.kind) || battle.status.kind === 'unknown') add('battle.status', 'status-required', 'Resolve status and applicable duration.');
  else if (battle.status.kind !== 'none') requireKnown(battle.status.duration, 'battle.status.duration', 'status-duration-required');
  if (!object(battle.disruptionState) || battle.disruptionState.state !== 'known') add('battle.disruptionState', 'disruption-state-required', 'Resolve disruption counters and phase.');
  if (scenario.team.mega) {
    const mega = scenario.team.mega, mon = scenario.team.members[mega.slot];
    const reference = mon?.reference?.megas?.find(row => row.name === mega.name);
    if (!reference || !resolvedCopy(mega.reference, reference)) add('team.mega.reference', 'mega-reference-required', 'Resolve the selected Mega reference completely from its parent variant.');
    if (!reference || !resolvedCopy(mega.type, reference.type) || !resolvedCopy(mega.preEvolutionType, mon.type)) add('team.mega', 'mega-metadata-required', 'Resolve the selected Mega and pre-evolution types.');
    if (!integer(mega.msu)) add('team.mega.msu', 'msu-required', 'Resolve the selected Mega applied MSU.');
    if (!object(battle.mega) || battle.mega.state !== 'known') add('battle.mega', 'mega-state-required', 'Resolve battle evolution state, gauge and stone separately from MSU.');
    else {
      requireKnown(battle.mega.stone, 'battle.mega.stone', 'mega-stone-required');
      requireKnown(battle.mega.gauge, 'battle.mega.gauge', 'mega-gauge-required');
      if (typeof battle.mega.evolved !== 'boolean') add('battle.mega.evolved', 'mega-evolution-required', 'Record the current evolution state.');
    }
  }
  const stage = scenario.provenance.caller.stage;
  if (stage?.kind === 'EB' && !integer(stage.battleLevel, 1)) add('provenance.caller.stage.battleLevel', 'eb-level-required', 'Choose the exact escalation battle level.');
  for (const domain of ['skyfall', 'disruptions']) {
    const continuation = scenario.continuation[domain];
    const kinds = domain === 'skyfall' ? ['sequence', 'model'] : ['none', 'program', 'custom'];
    if (!object(continuation) || !kinds.includes(continuation.kind)) add(`continuation.${domain}`, `${domain}-required`, 'Resolve the continuation program/model or explicit custom conditions.');
    else if ((continuation.kind === 'sequence' && !Array.isArray(continuation.sequence)) || (continuation.kind === 'model' && (!text(continuation.id) || !object(continuation.parameters))) || (['program', 'custom'].includes(continuation.kind) && !object(continuation.program))) add(`continuation.${domain}`, `${domain}-required`, 'Provide the declared sequence/model/program parameters.');
  }
  if (scenario.skillHistory.state !== 'known' || !object(scenario.skillHistory.values)) add('skillHistory', 'skill-history-required', 'Resolve the applicable skill history; unknown is not zero.');
  checkAction(action, scenario, add);
  return { ok: issues.length === 0, supported: true, issues };
}

function checkAction(action, scenario, add) {
  if (!object(action) || action.kind !== 'swap') { add('action', 'action', 'Provide a directed swap action.'); return; }
  if (!integer(action.pickup, 0, 35) || !integer(action.destination, 0, 35) || action.pickup === action.destination) add('action', 'swap-endpoints', 'Pickup and destination must be distinct board indices 0–35.');
  if (!integer(action.elapsedMs)) add('action.elapsedMs', 'action-timing', 'Record nonnegative elapsed swap milliseconds.');
  for (const kind of ['taps', 'waits']) {
    if (!Array.isArray(action[kind])) { add(`action.${kind}`, 'action-timing', 'Record an ordered timestamped list.'); continue; }
    let previous = -1;
    action[kind].forEach((event, index) => {
      if (!object(event) || !integer(event.atMs) || event.atMs < previous) { add(`action.${kind}.${index}`, 'action-timing', 'Timestamps must be nonnegative and ordered.'); return; }
      previous = event.atMs;
      if (kind === 'waits' && !integer(event.durationMs)) add(`action.${kind}.${index}`, 'action-timing', 'Wait duration must be nonnegative milliseconds.');
      if (kind === 'taps') {
        const targets = Array.isArray(event.target) ? event.target : [event.target];
        if (targets.length === 0 || targets.some(target => !integer(target, 0, 35))) add(`action.${kind}.${index}`, 'tap-target', 'Tap targets must be board indices 0–35.');
        if (!scenario.team.mega) add(`action.${kind}.${index}`, 'tap-mega-required', 'A tap action needs a selected supported Mega.');
      }
      if (scenario.rules.mode === 'timed' && known(scenario.analysis.windowMs) && event.atMs + (kind === 'waits' ? event.durationMs : 0) > scenario.analysis.windowMs.value) add(`action.${kind}.${index}`, 'action-horizon', 'Action events must lie within the shared evaluation window.');
    });
  }
  if (scenario.rules.mode === 'timed' && known(scenario.analysis.windowMs) && action.elapsedMs > scenario.analysis.windowMs.value) add('action.elapsedMs', 'action-horizon', 'The swap must complete within the shared evaluation window.');
}

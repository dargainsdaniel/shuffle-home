import { SKILL_RULES, RULESET } from './skills.mjs';
import { MEGA_RULES } from './megas.mjs';
import { validateDraft, SCHEMA_VERSION } from '../schema.mjs';

/** Local attributed inventory versions, not game release/platform parity identifiers. */
export const RULES_VERSION = RULESET.rulesVersion;
export const DATA_VERSION = RULESET.dataVersion;
export const PLATFORMS = Object.freeze(['Mobile', '3DS']);
const records = new Map([...SKILL_RULES, ...MEGA_RULES, ...RULESET.phases].map(record => [record.id, record]));

/**
 * @typedef {object} RuleRecord
 * @property {string} id Exact original skill/Mega identity or reserved @phase/name.
 * @property {'skill'|'mega'|'phase'} kind
 * @property {string} rulesVersion Attributed local model identifier.
 * @property {string} dataVersion Frozen source bundle identifier.
 * @property {object} parameters Named quantities with explicit units, source assertions and qualifiers.
 * @property {object} eligibility Source evidence and unresolved executable predicate.
 * @property {object} order Source evidence and unresolved executable transition.
 * @property {string[]} stateDependencies Exact scenario domains consumed by this family.
 * @property {object[]} evidence Path/hash with physical span or source JSON/selection pointer.
 * @property {object[]} unresolved Semantic gaps, separate from missing handler and observations.
 * @property {object[]} conflicts Original conflicting quantities/conditions and selected attribution.
 * @property {object} implementation Unimplemented and handler:null in Task2.
 * @property {object} observed Bounded reviewed-corpus trace status/count; never source evidence.
 * @property {object} platformApplicability Uncertified; shared parameters do not prove platform parity.
 * @property {boolean} supported False in the Task2 source inventory.
 *
 * Records and nested data are immutable. This is a source registry, not a handler registry.
 * Later Tasks3–6 may join a reviewed module-owned capability table by exact rule/platform/version,
 * with actual imported handler refs, selected predicates/order and independent case receipts.
 * Such a layer must not accept scenario/caller capability flags or mutate these source assertions.
 * Handler support and observed game parity must remain independent dimensions.
 */
function lookupError(code, id, platform, version) {
  return Object.assign(new RangeError(`${code}: ${String(id)} (${String(platform)}, ${String(version)})`), { code, id, platform, version });
}
function checkContext(id, platform, version) {
  if (version !== RULES_VERSION) throw lookupError('unsupported-rules-version', id, platform, version);
  if (!PLATFORMS.includes(platform)) throw lookupError('unsupported-platform', id, platform, version);
}

/** Exact lookup only. Unknown id/context throws RangeError with code/id/platform/version. @returns {RuleRecord} */
export function getRule(id, platform, version) {
  checkContext(id, platform, version);
  if (typeof id !== 'string' || !records.has(id)) throw lookupError('unknown-rule', id, platform, version);
  return records.get(id);
}

/** Return an immutable array of immutable source records; no aliasing or version fallback. */
export function listRules(kind, platform, version) {
  checkContext(undefined, platform, version);
  if (!['skill', 'mega', 'phase'].includes(kind)) throw lookupError('unknown-rule-kind', kind, platform, version);
  return Object.freeze([...records.values()].filter(record => record.kind === kind));
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const known = value => object(value) && value.state === 'known';
function containsUnknown(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  return value.state === 'unknown' || Object.values(value).some(child => containsUnknown(child, seen));
}

/**
 * @typedef {object} CoverageReport
 * @property {'complete'|'incomplete'} status Task2 always incomplete where analysis is requested.
 * @property {boolean} complete Requires all applicable semantics/handlers; never parameter-row presence.
 * @property {object} versions Requested rules/data/platform plus exact available identifiers.
 * @property {Array<{id:string,kind:string,paths:string[],scope:string,dimensions:object}>} required Deduplicated rules with all active consuming paths.
 * @property {Array<{code:string,ruleId?:string,path:string,detail:string}>} blockers Named input/context/semantic/handler gaps.
 * @property {Array<{id:string,paths:string[],reason:string}>} excluded Attributed outside-output exclusions.
 * @property {object[]} inputIssues Task1 draft issues plus explicit established scenario-domain readiness diagnostics, never repaired.
 * @property {'open'} calc05 Inventory/tests do not close source/game coverage.
 * @property {object} counts Required source records, missing semantic/handler dimensions and observed count.
 *
 * Pure document consumer. Imports the reviewed Task1 validator; does not define a second Scenario.
 * Coverage is conservative at scenario level: all potentially active skills/supports/whole-action phases
 * are required. No action is supplied, so this is not an eligibility decision for a particular match.
 * Unknown and malformed documents return blockers; requested rule errors never escape the report.
 */
export function requiredCoverage(scenario) {
  const report = { status: 'incomplete', complete: false, calc05: 'open',
    versions: { platform: scenario?.rules?.platform, rulesVersion: scenario?.rules?.rulesVersion,
      dataVersion: scenario?.provenance?.dataVersion, availableRulesVersion: RULES_VERSION, availableDataVersion: DATA_VERSION },
    required: [], excluded: [], blockers: [], inputIssues: [], counts: {} };
  const required = new Map(), excluded = new Map(), uniqueBlockers = new Set();
  const block = (code, ruleId, path, detail) => {
    const key = JSON.stringify([code, ruleId, path]);
    if (!uniqueBlockers.has(key)) { report.blockers.push({ code, ...(ruleId === undefined ? {} : { ruleId }), path, detail }); uniqueBlockers.add(key); }
  };
  const input = (path, code, message) => {
    if (!report.inputIssues.some(issue => issue.path === path && issue.code === code)) report.inputIssues.push({ path, code, message });
    block(code, undefined, path, message);
  };
  const requireKnownInput = (value, path, code) => {
    if (!known(value)) input(path, code, 'Resolve this applicable scenario input explicitly before analysis.');
  };
  const finish = () => {
    report.required = [...required.values()]; report.excluded = [...excluded.values()];
    report.counts = { requiredRecords: required.size, outsideOutputExcluded: excluded.size,
      semanticBlockers: report.blockers.filter(item => item.code === 'semantics-unresolved').length,
      unimplementedHandlers: report.blockers.filter(item => item.code === 'handler-unimplemented').length,
      observedGameTraces: 0, blockers: report.blockers.length };
    return report;
  };
  let validation;
  try { validation = validateDraft(scenario); }
  catch { block('invalid-document', undefined, '', 'Document cannot be inspected by the reviewed Scenario validator.'); return finish(); }
  report.inputIssues = validation.issues.map(issue => ({ ...issue }));
  for (const issue of validation.issues) block(issue.code, undefined, issue.path, issue.message);
  if (!object(scenario) || scenario.schemaVersion !== SCHEMA_VERSION || validation.issues.some(issue => issue.code === 'json-value')) return finish();
  const platform = scenario.rules?.platform, version = scenario.rules?.rulesVersion;
  try { checkContext(undefined, platform, version); }
  catch (error) { block(error.code, undefined, error.code === 'unsupported-platform' ? 'rules.platform' : 'rules.rulesVersion', error.message); return finish(); }
  if (scenario.provenance?.dataVersion !== DATA_VERSION)
    block('unsupported-data-version', undefined, 'provenance.dataVersion', 'The requested source bundle is not this attributed inventory; no fallback or data authentication is inferred.');
  // These are the already-reviewed Scenario domain requirements, independent of
  // the active skill and of handler coverage. No Action or mechanic payload is invented.
  const battle = object(scenario.battle) ? scenario.battle : {};
  requireKnownInput(battle.hpBar, 'battle.hpBar', 'hp-bar-required');
  if (known(battle.hpBar) && battle.hpBar.value === true) requireKnownInput(battle.remainingHP, 'battle.remainingHP', 'hp-required');
  if (known(battle.hpBar) && battle.hpBar.value === false && battle.remainingHP?.state !== 'not-applicable')
    input('battle.remainingHP', 'hp-not-applicable', 'Record HP as not-applicable for a stage with no HP bar.');
  if (scenario.rules?.mode === 'moves') requireKnownInput(battle.remainingMoves, 'battle.remainingMoves', 'moves-required');
  else if (scenario.rules?.mode === 'timed') {
    requireKnownInput(battle.remainingTimeMs, 'battle.remainingTimeMs', 'time-required');
    requireKnownInput(scenario.analysis?.windowMs, 'analysis.windowMs', 'horizon-required');
  }
  if (scenario.team?.mega) {
    if (!known(battle.mega)) input('battle.mega', 'mega-state-required', 'Resolve battle evolution state, gauge and stone separately from selected Mega metadata/MSU.');
    else {
      requireKnownInput(battle.mega.stone, 'battle.mega.stone', 'mega-stone-required');
      requireKnownInput(battle.mega.gauge, 'battle.mega.gauge', 'mega-gauge-required');
      if (typeof battle.mega.evolved !== 'boolean') input('battle.mega.evolved', 'mega-evolution-required', 'Record the explicit current evolution state.');
    }
  }
  function need(id, path) {
    let record;
    try { record = getRule(id, platform, version); }
    catch (error) { block(error.code, id, path, error.message); return; }
    if (record.scope === 'outside-action-output') {
      if (!excluded.has(id)) excluded.set(id, { id, paths: [], reason: record.scopeReason });
      if (!excluded.get(id).paths.includes(path)) excluded.get(id).paths.push(path);
      return;
    }
    if (required.has(id)) { if (!required.get(id).paths.includes(path)) required.get(id).paths.push(path); return; }
    required.set(id, { id, kind: record.kind, paths: [path], scope: record.scope,
      dimensions: { parameters: 'source-assertions', eligibility: record.eligibility.status, order: record.order.status,
        implementation: record.implementation.status, observed: record.observed.status, observedTraceCount: record.observed.traceCount,
        platformApplicability: record.platformApplicability.status } });
    block('semantics-unresolved', id, path, record.unresolved.map(item => `${item.code}: ${item.detail}`).join(' '));
    block('handler-unimplemented', id, path, 'No executable handler is supplied by the Task2 source inventory.');
    // A source-selected handler may later be usable without game parity; keep this distinction explicit.
    block('platform-applicability-uncertified', id, path, record.platformApplicability.sourcePlatform);
    for (const dependency of record.stateDependencies) {
      const value = dependency.split('.').reduce((current, key) => current?.[key], scenario);
      if (dependency === 'skillHistory' && (!known(value) || containsUnknown(value)))
        block('state-unresolved', id, dependency, 'Resolve family-specific history/pending modifier state; unknown is not zero or no-op.');
      if (dependency === 'battle.hpBar' && !known(value)) block('state-unresolved', id, dependency, 'HP-bar applicability must be explicit.');
      if (dependency === 'battle.remainingHP' && scenario.battle?.hpBar?.value === true && !known(value))
        block('state-unresolved', id, dependency, 'Remaining realized HP is required for the HP override.');
      if (dependency === 'battle.remainingMoves' && scenario.rules?.mode === 'moves' && !known(value))
        block('state-unresolved', id, dependency, 'Resolve the applicable move count and eligibility event.');
      if (dependency === 'battle.remainingTimeMs' && scenario.rules?.mode === 'timed' && !known(value))
        block('state-unresolved', id, dependency, 'Resolve remaining time and the applicable clock event.');
    }
  }
  for (const id of ['directed-swap', 'match-priority', 'damage', 'gravity-cascade', 'terminal']) need('@phase/' + id, 'board');
  const team = object(scenario.team) ? scenario.team : {};
  const members = Array.isArray(team.members) ? team.members : [];
  const defaults = Array.isArray(team.defaultSupports) ? team.defaultSupports : [];
  function support(value, path, obstacleAllowed = false) {
    if (object(value) && Object.hasOwn(value, 'kind')) {
      if (!obstacleAllowed || !['rock', 'block', 'coin'].includes(value.kind) || !object(value.state)) {
        block('obstacle-support', undefined, path, 'Use the reviewed explicit obstacle Support shape only in default/fifth roles.'); return;
      }
      need('@phase/obstacle-' + value.kind, path);
      if (containsUnknown(value.state)) block('obstacle-state-required', '@phase/obstacle-' + value.kind, path + '.state', 'Declared nested obstacle state is unresolved.');
      return;
    }
    if (!object(value) || value.state === 'unknown') { block('unresolved-support', undefined, path, 'Resolve this active role; it is neither an obstacle nor an empty board cell.'); return; }
    if (!object(value.reference)) block('unresolved-support', undefined, path + '.reference', 'Resolve the independent copied Member/form reference before skill or board analysis.');
    const id = value.activeSkill?.id;
    if (typeof id !== 'string' || !id) block('unresolved-skill', undefined, path + '.activeSkill.id', 'Resolve the exact active skill identity.');
    else if (records.has(id) && records.get(id).kind !== 'skill') block('invalid-skill-rule-kind', id, path + '.activeSkill.id', 'Use an exact skill identity; Mega and phase records are separate domains.');
    else need(id, path);
    const sl = value.activeSkill?.sl;
    if (!Number.isInteger(sl) || sl < 1 || sl > 5) block('unresolved-skill-level', typeof id === 'string' ? id : undefined, path + '.activeSkill.sl', 'Resolve the active skill level within 1–5; no inactive skill or default is substituted.');
  }
  const count = known(team.supportCount) && [3, 4].includes(team.supportCount.value) ? team.supportCount.value : 4;
  if (!known(team.supportCount) || ![3, 4].includes(team.supportCount.value))
    block('unresolved-support-count', undefined, 'team.supportCount', 'Explicit support count 3 or 4 is required; guide names do not imply it.');
  for (let slot = 0; slot < count; slot++) {
    if (members[slot] === '__empty__') {
      need('@phase/default-support', `team.members.${slot}`);
      const index = defaults.findIndex(row => row?.slot === slot);
      if (index < 0) block('default-support-required', '@phase/default-support', `team.members.${slot}`, 'A deliberate vacancy needs an explicit default Support.');
      else support(defaults[index].member, `team.defaultSupports.${index}.member`, true);
    } else support(members[slot], `team.members.${slot}`);
  }
  if (Array.isArray(team.nonSupports)) team.nonSupports.forEach((value, index) => support(value, `team.nonSupports.${index}`));
  if (known(team.fifthSupport)) { need('@phase/fifth-support', 'team.fifthSupport'); support(team.fifthSupport.value, 'team.fifthSupport.value', true); }
  else if (team.fifthSupport?.state !== 'not-applicable') block('fifth-support-required', '@phase/fifth-support', 'team.fifthSupport', 'Resolve or explicitly mark the fifth support not applicable.');
  if (team.mega !== null && team.mega !== undefined) {
    if (typeof team.mega.name !== 'string') block('unresolved-mega', undefined, 'team.mega.name', 'Resolve an exact catalog Mega variant.');
    else {
      need(team.mega.name, 'team.mega');
      const record = records.get(team.mega.name);
      if (record && record.kind !== 'mega') block('invalid-mega-rule-kind', team.mega.name, 'team.mega.name', 'A skill or phase identity cannot stand in for a Mega variant.');
      if (record?.parameters?.taps) need('@phase/tap-timeline', 'team.mega');
    }
    need('@phase/mega-evolution', 'team.mega');
  }
  if (Array.isArray(scenario.board)) scenario.board.forEach((cell, index) => {
    const path = `board.${index}`;
    if (cell?.icon === null || cell?.icon === undefined) block('unresolved-board-icon', undefined, path + '.icon', 'An unpainted icon is unresolved, not empty space or a zero-effect icon.');
    if (cell?.icon?.kind === 'pokemon') {
      const active = members.slice(0, count).filter(object);
      for (let slot = 0; slot < count; slot++) if (members[slot] === '__empty__') {
        const fallback = defaults.find(row => row?.slot === slot)?.member;
        if (object(fallback) && !Object.hasOwn(fallback, 'kind')) active.push(fallback);
      }
      if (Array.isArray(team.nonSupports)) active.push(...team.nonSupports);
      if (known(team.fifthSupport) && object(team.fifthSupport.value) && !Object.hasOwn(team.fifthSupport.value, 'kind')) active.push(team.fifthSupport.value);
      if (!active.some(member => object(member) && member.pokemonId === cell.icon.pokemonId && object(member.reference)))
        block('board-member-required', undefined, path + '.icon', 'Resolve this exact board Pokémon/form through active support/default/non/fifth Member roles.');
    }
    if (['rock', 'block', 'coin'].includes(cell?.icon?.kind)) need('@phase/obstacle-' + cell.icon.kind, path);
    if (cell?.frozen || cell?.cloud) need('@phase/overlays', path);
    if (cell?.icon?.kind === 'empty') need('@phase/empty-start', path);
    if (containsUnknown(cell?.state)) block('state-unresolved', undefined, path + '.state', 'Declared board mechanical state remains unresolved.');
  });
  if (scenario.rules?.mode === 'timed') need('@phase/timed-clock', 'rules.mode');
  if (Array.isArray(scenario.rules?.items) && scenario.rules.items.length) need('@phase/items', 'rules.items');
  const skyfall = scenario.continuation?.skyfall;
  if (skyfall?.kind === 'sequence') {
    need('@phase/skyfall-sequence', 'continuation.skyfall');
    if (!Array.isArray(skyfall.sequence)) input('continuation.skyfall', 'skyfall-required', 'Provide the declared skyfall sequence array.');
  } else if (skyfall?.kind === 'model') {
    need('@phase/skyfall-model', 'continuation.skyfall');
    if (typeof skyfall.id !== 'string' || !skyfall.id.trim() || !object(skyfall.parameters)) input('continuation.skyfall', 'skyfall-required', 'Provide the declared model identity and parameters object.');
  } else input('continuation.skyfall', 'skyfall-required', 'Resolve the explicit finite sequence or declared distribution model.');
  const disruptions = scenario.continuation?.disruptions;
  if (['program', 'custom'].includes(disruptions?.kind)) {
    need('@phase/disruptions', 'continuation.disruptions');
    if (!object(disruptions.program)) input('continuation.disruptions', 'disruptions-required', 'Provide the declared disruption program object.');
  } else if (disruptions?.kind !== 'none') input('continuation.disruptions', 'disruptions-required', 'Resolve the enemy program or explicit none condition.');
  return finish();
}

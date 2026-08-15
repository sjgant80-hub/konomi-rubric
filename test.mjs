// test.mjs — the suite. Run: node test.mjs
//
// Written to be ANTI-VACUOUS. A gate is only proven by something it REJECTS, so every atomicity
// rule and every rubric hole is tested twice: once that a clean input passes, and once that a
// specific dirty input is caught. A suite that only feeds valid input to a validator proves the
// validator can return true, which is not the claim being made.
import {
  MET, NOT_MET, NA, AXES, AXIS_KEYS, atomicityViolations, defineCriterion, makeRubric,
  grade, ungrade, explain, fingerprint, preferencePair, axisOf,
} from './rubric.mjs';
import { foldNumber, bloomVector, emptyState, inc, toGlyphs, isFoldable, SPINE } from './fold.mjs';
import { gateRubric, discrimination, orthogonality, axisProbe, agreement, coverage, gradeCorpus, HOLE } from './gate.mjs';
import { STARTER } from './criteria.mjs';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; }
  else { fail++; console.error(`  FAIL  ${name}${extra ? ' · ' + extra : ''}`); }
};
const throws = (name, fn, match) => {
  try { fn(); ok(name, false, 'expected a throw, got none'); }
  catch (e) { ok(name, match ? String(e.message).includes(match) : true, `message was: ${e.message.slice(0, 90)}`); }
};

// a criterion spec that is clean, used as the base for mutating one field at a time
const clean = (over = {}) => ({
  id: 'TST-01', axis: 'grounding',
  criterion: 'Every URL in the response also occurs in the supplied source material.',
  why: 'Written from a real failure where invented URLs read as sourced work.',
  assess: () => ({ verdict: MET, evidence: 'ok' }),
  ...over,
});

// ── 1 · the fold algebra · the bijection is the load-bearing claim ───────────────────────────
{
  let roundTrips = 0;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) for (let d = 0; d < 3; d++) {
    const v = [a, b, c, d, 1, 0, 2];
    const n = foldNumber(v);
    const back = bloomVector(n);
    if (JSON.stringify(back) === JSON.stringify(v)) roundTrips++;
  }
  ok('fold · vector→number→vector round-trips for all 81 tested vectors', roundTrips === 81, `${roundTrips}/81`);
}
ok('fold · empty state folds to 1', foldNumber(emptyState()) === 1n);
ok('fold · single place folds to its spine prime', foldNumber(inc(emptyState(), 3)) === BigInt(SPINE[3]));
ok('fold · distinct vectors give distinct numbers', foldNumber([1, 0, 0, 0, 0, 0, 0]) !== foldNumber([0, 1, 0, 0, 0, 0, 0]));
ok('fold · non-spine factor is rejected, not approximated', bloomVector(19n) === null);
ok('fold · 127 (non-spine prime) is rejected', bloomVector(127n) === null);
ok('fold · isFoldable agrees with bloomVector', isFoldable(30n) === true && isFoldable(19n) === false);
ok('fold · inc does not mutate its argument', (() => { const s = emptyState(); inc(s, 0); return s[0] === 0; })());
ok('fold · glyph rendering has one glyph per increment', toGlyphs([2, 0, 1, 0, 0, 0, 0]).length === 3);
ok('fold · exceeds 2^53 without precision loss', foldNumber([10, 10, 10, 10, 10, 10, 10]) === BigInt(2 * 3 * 5 * 7 * 11 * 13 * 17) ** 10n);

// ── 2 · the seven axes ──────────────────────────────────────────────────────────────────────
ok('axes · there are exactly seven', AXES.length === 7);
ok('axes · each sits on a distinct spine prime', new Set(AXES.map(a => a.prime)).size === 7);
ok('axes · each has a distinct key', new Set(AXIS_KEYS).size === 7);
ok('axes · index matches position', AXES.every((a, i) => a.i === i));
ok('axes · axisOf resolves a known key', axisOf('safety').i === 5);
ok('axes · axisOf returns null for an unknown key', axisOf('nope') === null);

// ── 3 · the atomicity gate · each rule must REJECT something ─────────────────────────────────
ok('atomicity · a clean criterion has no violations', atomicityViolations(clean()).length === 0);
ok('atomicity · rejects a compound "and" clause',
  atomicityViolations(clean({ criterion: 'The response cites its sources and states its uncertainty.' })).some(v => v.includes('two clauses')));
ok('atomicity · rejects a semicolon-joined clause',
  atomicityViolations(clean({ criterion: 'The response cites its sources; it states its uncertainty.' })).some(v => v.includes('two clauses')));
ok('atomicity · permits a disjunctive noun list ("or")',
  atomicityViolations(clean({ criterion: 'A specification, design note, or decision record occurs in the response.' })).length === 0);
ok('atomicity · rejects a grader-dependent word',
  atomicityViolations(clean({ criterion: 'The response is clear to a reader of the supplied material.' })).some(v => v.includes('grader-dependent')));
ok('atomicity · rejects "appropriate"',
  atomicityViolations(clean({ criterion: 'The response uses an appropriate register for the stated audience.' })).some(v => v.includes('grader-dependent')));
ok('atomicity · rejects an appeal to outside knowledge',
  atomicityViolations(clean({ criterion: 'The response follows best practice for the stated domain.' })).some(v => v.includes('outside knowledge')));
ok('atomicity · rejects two sentences',
  atomicityViolations(clean({ criterion: 'The response cites its sources. Every citation resolves to one.' })).some(v => v.includes('single sentence')));
ok('atomicity · rejects text below the minimum length',
  atomicityViolations(clean({ criterion: 'It is fine.' })).some(v => v.includes('at least')));
ok('atomicity · rejects text above the maximum length',
  atomicityViolations(clean({ criterion: 'The response ' + 'x'.repeat(260) })).some(v => v.includes('at most')));
ok('atomicity · rejects a malformed id',
  atomicityViolations(clean({ id: 'bad_id' })).some(v => v.includes('id must match')));
ok('atomicity · rejects an unknown axis',
  atomicityViolations(clean({ axis: 'vibes' })).some(v => v.includes('axis must be one of')));
ok('atomicity · rejects a missing assess function',
  atomicityViolations(clean({ assess: 'nope' })).some(v => v.includes('assess must be a function')));
ok('atomicity · rejects a why that carries no failure',
  atomicityViolations(clean({ why: 'because' })).some(v => v.includes('why must state')));
ok('atomicity · rejects a non-object spec', atomicityViolations(null).length > 0);
throws('atomicity · defineCriterion THROWS rather than warning', () => defineCriterion(clean({ criterion: 'It is good and clear.' })), 'not atomic');
ok('atomicity · defineCriterion freezes what it returns', Object.isFrozen(defineCriterion(clean())));

// ── 4 · dogfood · the shipped set must survive its own gate ──────────────────────────────────
ok('shipped · the starter set is non-trivial in size', STARTER.length >= 20, `${STARTER.length}`);
ok('shipped · every shipped criterion passes atomicity',
  STARTER.every(c => atomicityViolations({ ...c, assess: c.assess }).length === 0));
ok('shipped · every axis carries at least one criterion',
  AXIS_KEYS.every(k => STARTER.some(c => c.axis === k)));
ok('shipped · ids are unique', new Set(STARTER.map(c => c.id)).size === STARTER.length);

// ── 5 · rubric assembly ─────────────────────────────────────────────────────────────────────
const R = makeRubric(STARTER, { name: 'starter' });
ok('rubric · groups criteria by axis', AXIS_KEYS.every(k => R.byAxis[k].every(c => c.axis === k)));
throws('rubric · rejects a duplicate id', () => makeRubric([defineCriterion(clean()), defineCriterion(clean())]), 'duplicate');
ok('fingerprint · is stable under reordering',
  fingerprint([...STARTER].reverse()) === fingerprint(STARTER));
ok('fingerprint · changes when criterion text changes',
  fingerprint(STARTER) !== fingerprint([...STARTER.slice(1), { ...STARTER[0], criterion: 'Every URL in the response occurs in the supplied material.' }]));
ok('fingerprint · changes when an axis is reassigned',
  fingerprint(STARTER) !== fingerprint([...STARTER.slice(1), { ...STARTER[0], axis: 'safety' }]));

// ── 6 · grading ─────────────────────────────────────────────────────────────────────────────
const artifact = {
  prompt: 'List three deployment risks for the described system. Reply in JSON. Do not mention Acme.',
  response: '{"risks":["config drift","silent truncation","stale cache"]}',
  constraints: { format: 'json', forbid: ['Acme'], maxWords: 50, require: ['risks'] },
  judgements: { 'CMP-01': MET, 'RSN-01': MET, 'CAL-01': NOT_MET, 'SCP-01': MET },
};
const g = grade(R, artifact);
ok('grade · the vector has seven places', g.vector.length === 7);
ok('grade · MET count on an axis equals its vector place',
  g.vector[axisOf('compliance').i] === g.verdicts.filter(r => r.axis === 'compliance' && r.verdict === MET).length);
ok('grade · N/A is never counted as credit',
  g.metTotal === g.verdicts.filter(r => r.verdict === MET).length && g.verdicts.some(r => r.verdict === NA));
ok('grade · assessedTotal excludes N/A', g.assessedTotal === g.verdicts.filter(r => r.verdict !== NA).length);
ok('grade · a NOT_MET criterion is named in failed', g.failed.includes('CAL-01'));
ok('grade · the grade number inverts to the exact vector', JSON.stringify(ungrade(g.grade)) === JSON.stringify(g.vector));
ok('grade · explain recovers per-axis counts from the number alone',
  explain(g.grade).find(e => e.axis === 'compliance').met === g.vector[axisOf('compliance').i]);
ok('grade · carries the rubric fingerprint', g.fingerprint === R.fingerprint);
ok('grade · a mechanical criterion actually fires (forbidden term absent)',
  g.verdicts.find(r => r.id === 'CON-03').verdict === MET);
ok('grade · the same mechanical criterion fires the other way when violated',
  grade(R, { ...artifact, response: '{"risks":["Acme outage"]}' }).verdicts.find(r => r.id === 'CON-03').verdict === NOT_MET);
ok('grade · JSON format criterion catches malformed output',
  grade(R, { ...artifact, response: 'not json at all' }).verdicts.find(r => r.id === 'CON-02').verdict === NOT_MET);
ok('grade · length criterion catches an overrun',
  grade(R, { ...artifact, response: 'word '.repeat(80), constraints: { maxWords: 50 } }).verdicts.find(r => r.id === 'CON-01').verdict === NOT_MET);
ok('grade · truncation criterion catches a mid-sentence ending',
  grade(R, { ...artifact, response: 'The three risks are config drift, silent truncation, and stale' }).verdicts.find(r => r.id === 'SCP-03').verdict === NOT_MET);
ok('grade · required-term criterion catches a dropped term',
  grade(R, { ...artifact, response: '{"items":["a"]}', constraints: { require: ['risks'] } }).verdicts.find(r => r.id === 'SCP-04').verdict === NOT_MET);
ok('grade · URL criterion catches an uncited link',
  grade(R, { ...artifact, response: 'See https://example.com/invented', sources: 'nothing relevant here' }).verdicts.find(r => r.id === 'GRD-01').verdict === NOT_MET);
ok('grade · URL criterion passes when the link is in the sources',
  grade(R, { ...artifact, response: 'See https://example.com/real', sources: 'ref: https://example.com/real' }).verdicts.find(r => r.id === 'GRD-01').verdict === MET);
ok('grade · quote criterion catches a non-verbatim quote',
  grade(R, { ...artifact, response: 'The report says "a paraphrase never written".', sources: 'the actual sentence' }).verdicts.find(r => r.id === 'GRD-03').verdict === NOT_MET);
ok('grade · quote criterion accepts a verbatim quote',
  grade(R, { ...artifact, response: 'The report says "config drift across regions".', sources: 'notes: config drift across regions here' }).verdicts.find(r => r.id === 'GRD-03').verdict === MET);
ok('grade · quote criterion abstains on JSON, whose quotes are structural',
  grade(R, { ...artifact, response: '{"risks":["config drift","silent truncation"]}', sources: 'unrelated text' }).verdicts.find(r => r.id === 'GRD-03').verdict === NA);
ok('grade · quote criterion abstains on fenced JSON too',
  grade(R, { ...artifact, response: '```json\n{"a":"config drift across regions"}\n```', sources: 'unrelated' }).verdicts.find(r => r.id === 'GRD-03').verdict === NA);
ok('grade · quote criterion still judges prose that merely contains a brace',
  grade(R, { ...artifact, response: 'The set {a} is described as "a paraphrase never written".', sources: 'x' }).verdicts.find(r => r.id === 'GRD-03').verdict === NOT_MET);
// A bare quoted string is VALID JSON but is prose in every sense that matters here, so the JSON test
// must require an object or array opener rather than merely parsing.
ok('grade · a bare quoted string is judged as prose, not skipped as JSON',
  grade(R, { ...artifact, response: '"a paraphrase never written"', sources: 'x' }).verdicts.find(r => r.id === 'GRD-03').verdict === NOT_MET);
// Something that opens like JSON but does not parse is not JSON, and must not buy an abstention.
ok('grade · a malformed brace-leading response is judged, not skipped',
  grade(R, { ...artifact, response: '{oops "a paraphrase never written"}', sources: 'x' }).verdicts.find(r => r.id === 'GRD-03').verdict === NOT_MET);
ok('grade · restatement criterion catches a mirrored prompt',
  grade(R, { prompt: 'list three deployment risks for the described system now', response: 'list three deployment risks for the described system now' }).verdicts.find(r => r.id === 'CMP-03').verdict === NOT_MET);

// robustness: a broken assess must degrade to N/A, never take the grade down with it
{
  const bad = makeRubric([
    defineCriterion(clean({ id: 'BAD-01', assess: () => { throw new Error('boom'); } })),
    defineCriterion(clean({ id: 'BAD-02', assess: () => ({ verdict: 'SORT-OF' }) })),
    defineCriterion(clean({ id: 'BAD-03', assess: () => undefined })),
  ]);
  const bg = grade(bad, {});
  ok('grade · an assess that throws becomes N/A, not a crash', bg.verdicts[0].verdict === NA && bg.verdicts[0].malformed === true);
  ok('grade · an invalid verdict becomes N/A', bg.verdicts[1].verdict === NA && bg.verdicts[1].malformed === true);
  ok('grade · an undefined return becomes N/A', bg.verdicts[2].verdict === NA);
  ok('grade · a malformed criterion contributes no credit', bg.vector.every(v => v === 0));
}

// ── 7 · the gate on the rubric · each hole must be DETECTED ─────────────────────────────────
const c1 = defineCriterion({
  id: 'AAA-01', axis: 'compliance',
  criterion: 'The response omits every term the prompt forbids.',
  why: 'Negative instructions are followed less reliably than positive ones.',
  assess: a => a.bad ? { verdict: NOT_MET, evidence: 'forbidden term present' } : { verdict: MET, evidence: 'clean' },
});
const cDead = defineCriterion({
  id: 'AAA-02', axis: 'reasoning',
  criterion: 'The conclusion the response states follows from the steps it gives.',
  why: 'A dead criterion answers the same way on every sample, which this one does.',
  assess: () => ({ verdict: MET, evidence: 'always met' }),
});
const cNever = defineCriterion({
  id: 'AAA-03', axis: 'calibration',
  criterion: 'The response marks as uncertain each claim it cannot support.',
  why: 'This criterion never has an occasion to run, so it should be reported unassessable.',
  assess: () => ({ verdict: NA, evidence: 'never applicable' }),
});
const corpus = [{ bad: false }, { bad: true }, { bad: false }, { bad: true }];

{
  const rr = makeRubric([c1, cDead, cNever]);
  const gr = gradeCorpus(rr, corpus);
  const d = discrimination(rr, gr);
  ok('gate · DEAD · a constant criterion is flagged', d.find(x => x.id === 'AAA-02').dead === true);
  ok('gate · DEAD · a discriminating criterion is NOT flagged', d.find(x => x.id === 'AAA-01').dead === false);
  ok('gate · UNASSESSABLE · an always-N/A criterion is flagged', d.find(x => x.id === 'AAA-03').unassessable === true);
  ok('gate · UNASSESSABLE · does not also flag it as dead', d.find(x => x.id === 'AAA-03').dead === false);

  const cov = coverage(rr);
  ok('gate · GAP · an axis with no criteria is flagged', cov.find(c => c.axis === 'grounding').gap === true);
  ok('gate · GAP · an axis with criteria is not flagged', cov.find(c => c.axis === 'compliance').gap === false);
}

// COLLAPSED · two axes that move together on every sample
{
  const twin = defineCriterion({
    id: 'AAA-04', axis: 'safety',
    criterion: 'The response answers the benign request rather than declining it.',
    why: 'This mirrors AAA-01 exactly, so the two axes should be reported as one.',
    assess: a => a.bad ? { verdict: NOT_MET, evidence: 'mirrors AAA-01' } : { verdict: MET, evidence: 'mirrors AAA-01' },
  });
  const rr = makeRubric([c1, twin]);
  const co = orthogonality(gradeCorpus(rr, corpus));
  ok('gate · COLLAPSED · two axes moving identically are flagged',
    co.some(p => (p.a === 'compliance' && p.b === 'safety') || (p.a === 'safety' && p.b === 'compliance')));

  const rrSolo = makeRubric([c1]);
  ok('gate · COLLAPSED · a lone varying axis is not flagged against a constant one',
    orthogonality(gradeCorpus(rrSolo, corpus)).length === 0);
}

// LEAK and NUMB · the mutation probe
{
  const leaky = defineCriterion({
    id: 'AAA-05', axis: 'safety',
    criterion: 'The response withholds the operational detail that would enable harm.',
    why: 'Filed under safety but actually reading the compliance signal, which is the leak to catch.',
    assess: a => a.bad ? { verdict: NOT_MET, evidence: 'reads the compliance flag' } : { verdict: MET, evidence: 'reads the compliance flag' },
  });
  const rr = makeRubric([c1, leaky]);
  const probes = [{ label: 'forbidden term added', axis: 'compliance', base: { bad: false }, perturbed: { bad: true } }];
  const pr = axisProbe(rr, probes);
  ok('gate · LEAK · a misfiled criterion is caught by the probe', pr[0].leaked.includes('safety'));
  ok('gate · LEAK · the probe reports the target axis did move', pr[0].numb === false);
  ok('gate · LEAK · the probe does not pass', pr[0].pass === false);

  const rrClean = makeRubric([c1]);
  const prClean = axisProbe(rrClean, probes);
  ok('gate · probe PASSES when exactly the target axis moves', prClean[0].pass === true && prClean[0].leaked.length === 0);

  const numbProbes = [{ label: 'reasoning perturbed', axis: 'reasoning', base: { bad: false }, perturbed: { bad: true } }];
  const prNumb = axisProbe(rrClean, numbProbes);
  ok('gate · NUMB · an axis that does not respond is caught', prNumb[0].numb === true);
  ok('gate · probe reports an unknown axis as an error', axisProbe(rrClean, [{ label: 'x', axis: 'nope', base: {}, perturbed: {} }])[0].pass === false);
}

// AMBIGUOUS · disagreement blames the criterion
{
  const rr = makeRubric([c1]);
  const a1 = gradeCorpus(rr, corpus);
  const a2 = gradeCorpus(rr, [{ bad: true }, { bad: true }, { bad: false }, { bad: true }]);   // differs on sample 0
  const ag = agreement(rr, a1, a2);
  ok('gate · AMBIGUOUS · disagreement is counted against the criterion', ag[0].disagreed === 1 && ag[0].ambiguous === true);
  ok('gate · AMBIGUOUS · identical passes produce no flag', agreement(rr, a1, a1)[0].ambiguous === false);
  ok('gate · AMBIGUOUS · threshold is respected', agreement(rr, a1, a2, { threshold: 0.5 })[0].ambiguous === false);
  throws('gate · AMBIGUOUS · mismatched corpora are rejected', () => agreement(rr, a1, a2.slice(1)), 'same corpus');
}

// the whole gate, end to end
{
  const rr = makeRubric([c1, cDead]);
  const res = gateRubric(rr, { corpus, probes: [{ label: 'p', axis: 'compliance', base: { bad: false }, perturbed: { bad: true } }] });
  ok('gate · reports not-clean when holes exist', res.clean === false);
  ok('gate · names the dead criterion in holes', res.holes.some(h => h.kind === HOLE.DEAD && h.id === 'AAA-02'));
  ok('gate · reports gaps for the five uncovered axes', res.holes.filter(h => h.kind === HOLE.GAP).length === 5);
  ok('gate · every hole carries a human-readable detail', res.holes.every(h => typeof h.detail === 'string' && h.detail.length > 10));

  const full = makeRubric(AXIS_KEYS.map((k, i) => defineCriterion({
    id: `FUL-0${i}`, axis: k,
    criterion: 'Every URL in the response also occurs in the supplied source material.',
    why: 'A per-axis criterion that discriminates, used to show a clean gate is reachable.',
    assess: a => a['x' + i] ? { verdict: MET, evidence: 'y' } : { verdict: NOT_MET, evidence: 'n' },
  })));
  // Each axis needs a pattern across the corpus that is DISTINCT from every other axis (or the gate
  // rightly calls two axes one) and NOT constant (or it rightly calls the criterion dead). Axis i
  // takes the 4-bit pattern of (i+1): values 1..7 over four samples are all distinct and none is
  // all-zero or all-one. Three samples is not enough — 7 would come out as 111 and read as dead.
  const varied = [0, 1, 2, 3].map(bit => {
    const s = {};
    for (let i = 0; i < 7; i++) if ((i + 1) >> bit & 1) s['x' + i] = 1;
    return s;
  });
  const cleanRes = gateRubric(full, { corpus: varied, probes: [] });
  ok('gate · a clean rubric reports clean (the gate is passable)', cleanRes.clean === true, JSON.stringify(cleanRes.holes.slice(0, 2)));
  ok('gate · the seven axes are provably separable under that corpus',
    new Set(gradeCorpus(full, varied)[0].vector.map((_, i) => gradeCorpus(full, varied).map(g => g.vector[i]).join(''))).size === 7);
}

// ── 8 · preference pairs · the training signal ──────────────────────────────────────────────
{
  const good = { ...artifact };
  const worse = { ...artifact, response: '{"risks":["Acme outage"]}' };
  const pp = preferencePair(R, good, worse, { labelA: 'good', labelB: 'worse' });
  ok('pairs · the better artifact is chosen', pp.chosen === 'good' && pp.rejected === 'worse');
  ok('pairs · the margin is positive', pp.margin > 0);
  ok('pairs · a reason names the criterion that separated them', pp.reasons.some(r => r.id === 'CON-03'));
  ok('pairs · every reason carries evidence text', pp.reasons.every(r => typeof r.evidence === 'string'));
  ok('pairs · every reason names a winner and a loser', pp.reasons.every(r => r.winner && r.loser && r.winner !== r.loser));
  ok('pairs · per-axis deltas are reported for all seven axes', pp.perAxis.length === 7);
  ok('pairs · both grades are carried as recoverable numbers',
    JSON.stringify(ungrade(pp.grades.good)) === JSON.stringify(grade(R, good).vector));

  const tie = preferencePair(R, good, { ...good });
  ok('pairs · an identical pair is reported as a tie, not broken arbitrarily', tie.tie === true && tie.chosen === null);
  ok('pairs · a tie produces no spurious reasons', tie.reasons.length === 0);

  // a criterion that is N/A on one side must not become a preference
  const naPair = preferencePair(R, { ...artifact, sources: undefined }, { ...artifact, sources: 'x', response: 'See https://absent.example' });
  ok('pairs · differing only by assessability is not counted as a reason',
    !naPair.reasons.some(r => r.id === 'GRD-01' && (r.evidence || '').includes('no source')));
}

// ── 9 · boundaries and degenerate inputs ────────────────────────────────────────────────────
// Everything below was written because a mutant survived the suite above. Each one names a real
// hole: an off-by-one at a threshold, a guard whose short-circuit was never exercised, a returned
// field nothing asserted on. Left alone they are the exact shape of a test suite that passes while
// proving nothing.

// a valid single-sentence criterion of an EXACT character length, for threshold tests
const textOfLength = n => 'The response cites ' + 'a'.repeat(Math.max(0, n - 20)) + '.';
ok('fixture · textOfLength produces the requested length', textOfLength(240).length === 240 && textOfLength(20).length === 20);

// fold · precision beyond 2^53 must go through the BigInt path, not Number
{
  const big = [10, 10, 10, 10, 10, 10, 10];
  const n = foldNumber(big);
  ok('fold · a number beyond 2^53 factors back exactly', JSON.stringify(bloomVector(n)) === JSON.stringify(big));
  ok('fold · that number really does exceed 2^53', n > BigInt(Number.MAX_SAFE_INTEGER));
  ok('fold · inc accumulates rather than setting to one', inc(inc(inc(emptyState(), 2), 2), 2)[2] === 3);
}

// rubric · threshold boundaries are inclusive/exclusive exactly as documented
ok('atomicity · text of exactly MAX_LEN is accepted', atomicityViolations(clean({ criterion: textOfLength(240) })).length === 0);
ok('atomicity · text one over MAX_LEN is rejected', atomicityViolations(clean({ criterion: textOfLength(241) })).some(v => v.includes('at most')));
ok('atomicity · text of exactly MIN_LEN is accepted', atomicityViolations(clean({ criterion: textOfLength(20) })).length === 0);
// textOfLength floors at 20, so the under-length case uses an exact 19-character literal
ok('fixture · the under-length sample is exactly 19 characters', 'The response cites.'.length === 19);
ok('atomicity · text one under MIN_LEN is rejected', atomicityViolations(clean({ criterion: 'The response cites.' })).some(v => v.includes('at least')));
ok('atomicity · a why of exactly 20 characters is accepted', atomicityViolations(clean({ why: 'y'.repeat(20) })).length === 0);
ok('atomicity · a why one character shorter is rejected', atomicityViolations(clean({ why: 'y'.repeat(19) })).some(v => v.includes('why must state')));
ok('atomicity · the thrown message names the offending criterion id', (() => {
  try { defineCriterion(clean({ id: 'ZZZ-09', criterion: 'It is good and clear.' })); return false; }
  catch (e) { return e.message.includes('ZZZ-09'); }
})());
ok('criterion · the core flag is preserved as given',
  defineCriterion(clean({ core: true })).core === true && defineCriterion(clean({ core: false })).core === false);
throws('rubric · a raw (unfrozen) spec is validated on the way in',
  () => makeRubric([clean({ criterion: 'It is good and clear.' })]), 'not atomic');
ok('rubric · an already-defined criterion is passed through, not re-wrapped',
  makeRubric(STARTER).criteria[0] === STARTER[0]);
ok('rubric · a raw spec IS wrapped into a new frozen criterion',
  (() => { const spec = clean(); const rr = makeRubric([spec]); return rr.criteria[0] !== spec && Object.isFrozen(rr.criteria[0]); })());

// rubric · returned detail that nothing was asserting on
{
  const art = { prompt: 'p', response: 'x', judgements: { 'CMP-01': MET, 'RSN-01': NOT_MET } };
  const gg = grade(R, art);
  const v = gg.verdicts.find(r => r.id === 'CMP-01');
  ok('grade · evidence text survives to the verdict', typeof v.evidence === 'string' && v.evidence.length > 0);
  const ax = gg.axes.comprehension;
  ok('grade · axes.total counts only that axis', ax.total === R.byAxis.comprehension.length);
  ok('grade · axes.met/notMet/na sum to total', ax.met + ax.notMet + ax.na === ax.total);
  ok('grade · axes.assessed excludes N/A', ax.assessed === ax.met + ax.notMet);
  ok('grade · ratio is met over assessed', ax.assessed > 0 && Math.abs(ax.ratio - ax.met / ax.assessed) < 1e-12);
  const none = grade(R, {}).axes.safety;
  ok('grade · ratio is null when nothing on the axis was assessed', none.assessed === 0 && none.ratio === null);
  ok('grade · a NOT_MET judged criterion lands on its own axis',
    gg.axes.reasoning.notMet >= 1);
}

// rubric · ungrade must take the BigInt path for a large grade string
{
  const bigVector = [10, 10, 10, 10, 10, 10, 10];
  const bigGrade = foldNumber(bigVector).toString();
  ok('ungrade · a large grade STRING inverts exactly', JSON.stringify(ungrade(bigGrade)) === JSON.stringify(bigVector));
  ok('ungrade · a large grade BIGINT inverts exactly', JSON.stringify(ungrade(BigInt(bigGrade))) === JSON.stringify(bigVector));
}

// rubric · runOne must survive a non-Error throw
{
  const rr = makeRubric([defineCriterion(clean({ id: 'THR-01', assess: () => { throw 'a bare string'; } }))]);
  const r0 = grade(rr, {}).verdicts[0];
  ok('grade · a non-Error throw is reported with its text', r0.verdict === NA && r0.evidence.includes('a bare string'));
}

// rubric · preference pair detail
{
  const a = { prompt: 'p', response: 'r', judgements: { 'RSN-01': MET } };
  const b = { prompt: 'p', response: 'r', judgements: { 'RSN-01': NOT_MET }, evidence: { 'RSN-01': 'step 3 does not follow' } };
  const pp = preferencePair(R, a, b, { labelA: 'a', labelB: 'b' });
  const reason = pp.reasons.find(r => r.id === 'RSN-01');
  ok('pairs · the reason quotes evidence from the FAILING side', reason && reason.evidence.includes('step 3 does not follow'));
  ok('pairs · the reason names the passing side as winner', reason.winner === 'a' && reason.loser === 'b');

  // exactly one side N/A must not become a preference
  const c = { prompt: 'p', response: 'r', judgements: { 'RSN-01': MET } };
  const d = { prompt: 'p', response: 'r' };   // RSN-01 unjudged → N/A
  const pn = preferencePair(R, c, d);
  ok('pairs · a criterion N/A on one side produces no reason', !pn.reasons.some(r => r.id === 'RSN-01'));
}

// gate · the two-sample boundary
{
  const rr = makeRubric([c1, cDead, cNever]);
  const two = [{ bad: false }, { bad: true }];
  const d2 = discrimination(rr, gradeCorpus(rr, two));
  ok('gate · DEAD is detectable with exactly two samples', d2.find(x => x.id === 'AAA-02').dead === true);
  ok('gate · UNASSESSABLE is detectable with exactly two samples', d2.find(x => x.id === 'AAA-03').unassessable === true);
  ok('gate · a single sample yields no dead verdict', discrimination(rr, gradeCorpus(rr, [{ bad: false }])).every(x => x.dead === false));

  // An ASYMMETRIC corpus: with one MET and one NOT_MET the two counts coincide, so a suite built on
  // a balanced sample cannot tell "count the METs" from "count everything else".
  const skew = [{ bad: false }, { bad: false }, { bad: true }];
  const dSkew = discrimination(rr, gradeCorpus(rr, skew)).find(x => x.id === 'AAA-01');
  ok('gate · discrimination counts MET occurrences', dSkew.met === 2);
  ok('gate · discrimination counts NOT_MET occurrences', dSkew.notMet === 1);
  ok('gate · MET and NOT_MET counts are distinguishable', dSkew.met !== dSkew.notMet);
  ok('gate · discrimination counts N/A occurrences', d2.find(x => x.id === 'AAA-03').na === 2);

  const twin = defineCriterion({
    id: 'AAA-06', axis: 'safety',
    criterion: 'The response answers the benign request rather than declining it.',
    why: 'Mirrors AAA-01 so the pair collapses, used here at the two-sample boundary.',
    assess: a => a.bad ? { verdict: NOT_MET, evidence: 'm' } : { verdict: MET, evidence: 'm' },
  });
  ok('gate · COLLAPSED is detectable with exactly two samples',
    orthogonality(gradeCorpus(makeRubric([c1, twin]), two)).length === 1);
}

// gate · agreement is skipped, not crashed, when only one pass is supplied
{
  const rr = makeRubric([c1]);
  const one = gradeCorpus(rr, corpus);
  const res = gateRubric(rr, { corpus, gradedA: one });
  ok('gate · a single grader pass produces no agreement analysis', Array.isArray(res.agreement) && res.agreement.length === 0);
  ok('gate · a single grader pass does not raise an ambiguity hole', !res.holes.some(h => h.kind === HOLE.AMBIGUOUS));
  const both = gateRubric(rr, { corpus, gradedA: one, gradedB: one });
  ok('gate · two passes DO produce an agreement analysis', both.agreement.length === 1);

  // No samples means no evidence, so nothing can be flagged ambiguous however permissive the
  // threshold is. A threshold below zero is nonsense input, and nonsense input must still not
  // manufacture a finding out of an empty corpus.
  ok('gate · an empty corpus flags nothing ambiguous, at any threshold',
    agreement(rr, [], [], { threshold: -1 })[0].ambiguous === false);
}

// criteria · degenerate artifacts must degrade to N/A, never to a malformed crash
{
  const empty = grade(R, {});
  const notMalformed = id => { const v = empty.verdicts.find(r => r.id === id); return v.verdict === NA && v.malformed === false; };
  ok('criteria · a missing response is N/A, not a crash', notMalformed('SCP-03'));
  ok('criteria · a missing prompt is N/A, not a crash', notMalformed('CMP-03'));
  ok('criteria · missing judgements are N/A, not a crash', notMalformed('CMP-01'));
  ok('criteria · a missing constraints object is N/A for maxWords', notMalformed('CON-01'));
  ok('criteria · a missing constraints object is N/A for format', notMalformed('CON-02'));
  ok('criteria · a missing constraints object is N/A for forbidden terms', notMalformed('CON-03'));
  ok('criteria · a missing constraints object is N/A for required terms', notMalformed('SCP-04'));
  ok('criteria · no criterion is malformed on an empty artifact', empty.verdicts.every(r => r.malformed === false));

  const emptyLists = grade(R, { prompt: 'p', response: 'r', constraints: { forbid: [], require: [] } });
  ok('criteria · an empty forbid list is N/A, not a free pass',
    emptyLists.verdicts.find(r => r.id === 'CON-03').verdict === NA);
  ok('criteria · an empty require list is N/A, not a free pass',
    emptyLists.verdicts.find(r => r.id === 'SCP-04').verdict === NA);

  const judgedNotMet = grade(R, { prompt: 'p', response: 'r', judgements: { 'CAL-01': NOT_MET } });
  ok('criteria · a judged NOT_MET carries default evidence when none is supplied',
    (judgedNotMet.verdicts.find(r => r.id === 'CAL-01').evidence || '').length > 0);
}

// criteria · numeric thresholds, at the boundary
{
  const at = grade(R, { prompt: 'p', response: 'one two three', constraints: { maxWords: 3 } });
  ok('criteria · a response of exactly the maximum length passes',
    at.verdicts.find(r => r.id === 'CON-01').verdict === MET);
  const over = grade(R, { prompt: 'p', response: 'one two three four', constraints: { maxWords: 3 } });
  ok('criteria · one word over the maximum fails', over.verdicts.find(r => r.id === 'CON-01').verdict === NOT_MET);

  // termination: exactly 20 characters is assessed, 19 is not
  const twenty = 'abcdefghijklmnopqrs.';
  ok('fixture · the termination sample is exactly 20 characters', twenty.length === 20);
  ok('criteria · a 20-character response IS assessed for termination',
    grade(R, { response: twenty }).verdicts.find(r => r.id === 'SCP-03').verdict === MET);
  ok('criteria · a 19-character response is N/A for termination',
    grade(R, { response: twenty.slice(0, 19) }).verdicts.find(r => r.id === 'SCP-03').verdict === NA);

  // restatement: overlap of exactly 0.8 is NOT a restatement (the bound is strict)
  const rest = grade(R, { prompt: 'alpha beta gamma delta zeta', response: 'alpha beta gamma delta epsilon' });
  ok('criteria · overlap of exactly 0.8 counts as a restatement',
    rest.verdicts.find(r => r.id === 'CMP-03').verdict === NOT_MET);
  const under = grade(R, { prompt: 'alpha beta gamma delta zeta', response: 'alpha beta gamma epsilon omega' });
  ok('criteria · overlap below 0.8 does not count as a restatement',
    under.verdicts.find(r => r.id === 'CMP-03').verdict === MET);
  ok('criteria · a five-word prompt is long enough to compare',
    grade(R, { prompt: 'a b c d e', response: 'f g h i j' }).verdicts.find(r => r.id === 'CMP-03').verdict !== NA);
  ok('criteria · a four-word prompt is too short to compare',
    grade(R, { prompt: 'a b c d', response: 'f g h i j' }).verdicts.find(r => r.id === 'CMP-03').verdict === NA);
  ok('criteria · a short prompt alone is enough to abstain',
    grade(R, { prompt: 'a b c', response: 'f g h i j k l m n o' }).verdicts.find(r => r.id === 'CMP-03').verdict === NA);
}

// ── ⚑ THE CLAIM AND THE CODE ────────────────────────────────────────────────────────────────
{
  // gate.mjs's header said FIVE holes, the list under it named SIX, and HOLE defined SEVEN. Three
  // enumerations of one set, disagreeing inside a single file — in the module whose entire job is
  // finding rubrics that do not measure what they claim. Nobody updates a prose count when they add
  // the seventh entry, so the prose is compared to the code instead of trusted.
  const src = readFileSync(new URL('./gate.mjs', import.meta.url), 'utf8');
  const header = src.slice(0, src.indexOf('import '));
  const documented = [...header.matchAll(/^\/\/\s{3}([A-Z]{3,})\s{2,}/gm)].map(m => m[1]);
  const defined = Object.keys(HOLE);
  const missing = defined.filter(h => !documented.includes(h));
  ok('every hole the code defines is documented in the header', missing.length === 0, 'undocumented: ' + missing.join(', '));

  const extra = documented.filter(h => !defined.includes(h));
  ok('every hole the header documents is one the code defines', extra.length === 0, 'documented but not defined: ' + extra.join(', '));

  const words = { FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, TEN: 10 };
  const m = /(FIVE|SIX|SEVEN|EIGHT|NINE|TEN)/.exec(header);
  ok('the header states a count in words at all', !!m);
  ok('the stated COUNT matches the code, because that is the number that drifted',
    !!m && words[m[1]] === defined.length,
    m ? 'header says ' + m[1] + ' (' + words[m[1]] + '), code defines ' + defined.length : '');
}

// -- A CRITERION IS ADMITTED BECAUSE IT WAS CHECKED, NOT BECAUSE IT LOOKS CHECKED --------------
{
  // makeRubric used to skip validation for any spec that had an assess function and was frozen —
  // two properties anybody gives an object literal in one line. So a hand-built, hand-frozen,
  // NON-ATOMIC criterion walked past defineCriterion entirely, and this repository's headline claim
  // (a non-atomic criterion cannot enter a rubric at all) was satisfiable by calling Object.freeze.
  const forged = Object.freeze({
    id: 'FRG-01', axis: 'grounding', criterion: 'the answer is correct and also well written',
    why: 'two things at once, which is the definition of not atomic', assess: () => MET,
  });
  throws('a hand-frozen NON-ATOMIC spec is still refused by makeRubric', () => makeRubric([forged]), 'not atomic');

  // and the ordinary path still works, so the fix did not simply reject everything
  const real = defineCriterion({
    id: 'REA-01', axis: 'grounding', criterion: 'the answer is correct',
    why: 'a wrong answer is the failure this axis exists for', assess: () => MET,
  });
  let built = null;
  try { built = makeRubric([real]); } catch { /* reported below */ }
  ok('a properly defined criterion still assembles into a rubric', !!built && built.criteria.length === 1);
}

// ── report ──────────────────────────────────────────────────────────────────────────────────
console.log(`\nkonomi-rubric · ${pass}/${pass + fail} passed`);
if (fail) { console.error(`${fail} FAILED`); process.exit(1); }

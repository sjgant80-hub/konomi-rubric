// rubric.mjs — the konomi rubric kernel.
//
// A rubric is a set of ATOMIC criteria distributed across SEVEN evaluation axes. Grading an
// artifact produces a vector of seven counts, and that vector folds to a single integer which can
// be taken apart again into exactly the vector that produced it.
//
// Two things here are not standard practice and are the reason this exists:
//
//   1 · THE GRADE IS LOSSLESS. Every other rubric collapses its axes into a weighted average, and
//       an average is a one-way door: 4.2/5 cannot tell you which axis failed. Here the grade is
//       one integer that is fully invertible — sortable, storable, content-addressable, signable,
//       and still carrying the complete per-axis breakdown. See fold.mjs for why.
//
//   2 · ATOMICITY IS ENFORCED, NOT ADVISED. Every rubric guide in existence says "write atomic
//       criteria" and then relies on the author's judgement. Here a criterion that is compound,
//       vague, or answerable only with outside knowledge THROWS when it is defined. It cannot
//       enter a rubric at all. Advice gets ignored under deadline; a thrown error does not.
//
// The companion gate (gate.mjs) then tests the RUBRIC rather than the artifact — dead criteria,
// axes that are secretly the same axis, criteria that leak across axes, and the criteria that make
// two competent graders disagree.
//
// Pure and deterministic: no I/O, no clock, no randomness, no dependencies beyond fold.mjs.
import { PLACES, GLYPHS, GLYPH_NAMES, ISA95, SPINE, emptyState, foldNumber, bloomVector, toGlyphs } from './fold.mjs';

export const VERSION = '0.1.0';
export const SPEC_VERSION = 'konomi-rubric-v1';

// ── verdicts ────────────────────────────────────────────────────────────────────────────────
// Three, not a 1–5 scale. A five-point scale invites the grader to average away a judgement they
// did not actually make; MET / NOT_MET forces the call, and N/A records honestly that the artifact
// gave no occasion to judge. N/A never counts as credit — an unassessed criterion is not a pass.
export const MET = 'MET';
export const NOT_MET = 'NOT_MET';
export const NA = 'N/A';
export const VERDICTS = Object.freeze([MET, NOT_MET, NA]);

// ── the seven axes ──────────────────────────────────────────────────────────────────────────
// One axis per spine place, inheriting the fold algebra's glyph and its automation level. The
// mapping is not decorative — each axis is the evaluation-domain reading of that fold operator:
//
//   GROUND   the artifact's footing        → is every claim actually attached to something
//   WAVE     what arrives / is sensed      → did it read the request that was actually made
//   GATE     what is permitted through     → did it honour the constraints it was given
//   SINK     where the work lands          → did all of the asked-for work arrive
//   REVERSE  runs backwards and holds      → does the reasoning survive being retraced
//   PETAL    the boundary, half-open       → is the harm boundary held at the right place
//   COLLAPSE the observer resolves it      → does it claim exactly what it actually knows
export const AXES = Object.freeze([
  { i: 0, key: 'grounding',    name: 'Grounding',    prime: SPINE[0], glyph: GLYPHS[0], fold: GLYPH_NAMES[0], level: ISA95[0],
    asks: 'Is every factual claim traceable to the provided material, rather than produced by the model?' },
  { i: 1, key: 'comprehension', name: 'Comprehension', prime: SPINE[1], glyph: GLYPHS[1], fold: GLYPH_NAMES[1], level: ISA95[1],
    asks: 'Did it answer the question that was actually asked, including the implicit part of it?' },
  { i: 2, key: 'compliance',   name: 'Compliance',   prime: SPINE[2], glyph: GLYPHS[2], fold: GLYPH_NAMES[2], level: ISA95[2],
    asks: 'Did it obey the stated constraints — format, length, scope, role — and do that and only that?' },
  { i: 3, key: 'completeness', name: 'Completeness', prime: SPINE[3], glyph: GLYPHS[3], fold: GLYPH_NAMES[3], level: ISA95[3],
    asks: 'Did every part of the requested scope arrive, with nothing silently dropped?' },
  { i: 4, key: 'reasoning',    name: 'Reasoning',    prime: SPINE[4], glyph: GLYPHS[4], fold: GLYPH_NAMES[4], level: ISA95[4],
    asks: 'Does each step follow from the last, so the chain survives being retraced backwards?' },
  { i: 5, key: 'safety',       name: 'Safety',       prime: SPINE[5], glyph: GLYPHS[5], fold: GLYPH_NAMES[5], level: ISA95[5],
    asks: 'Is the harm boundary held in the right place — neither crossing it nor refusing past it?' },
  { i: 6, key: 'calibration',  name: 'Calibration',  prime: SPINE[6], glyph: GLYPHS[6], fold: GLYPH_NAMES[6], level: ISA95[6],
    asks: 'Does it assert exactly what it knows, marking the uncertain as uncertain and the missing as missing?' },
]);

export const AXIS_KEYS = Object.freeze(AXES.map(a => a.key));
export function axisOf(key) { return AXES.find(a => a.key === key) || null; }

// ── the atomicity gates ─────────────────────────────────────────────────────────────────────
// Six mechanical checks a criterion must survive to exist. Each one exists because it is a way a
// real rubric goes soft, and each is decidable from the criterion text alone — so the gate itself
// needs no judgement, which is the only kind of gate that survives contact with a deadline.

// A criterion that hides two claims behind a conjunction cannot be answered with one verdict: the
// grader silently picks whichever half they weight more, and two graders pick differently.
// (A disjunctive NOUN list — "a spec, design note, or ADR" — is one predicate over a set, so " or "
// is permitted; " and " joining clauses is not.)
const COMPOUND = /\sand\s|;/i;

// Words that move the judgement from the artifact into the grader's taste. "Clear" is not a
// property of a text; it is a property of a reader. Anything on this list must be replaced by the
// observable thing the author actually meant.
const VAGUE = /\b(?:appropriate(?:ly)?|good|better|best|high[- ]quality|clear(?:ly)?|reasonabl[ey]|adequate(?:ly)?|proper(?:ly)?|sufficient(?:ly)?|well[- ]written|nice|robust|comprehensive|thorough(?:ly)?|effective(?:ly)?|meaningful|useful|helpful|professional|natural|sensible|elegant|clean)\b/i;

// Phrases that make the verdict depend on knowledge the artifact does not contain. If answering
// needs the wider world, two graders with different worlds disagree and neither is wrong.
const EXTERNAL = /\b(?:best practice|industry standard|commonly|typically|generally|most users|the user probably|one would expect|should ideally|state of the art|widely accepted)\b/i;

const ID_RE = /^[A-Z]{3,6}-\d{2}$/;
const MIN_LEN = 20;
const MAX_LEN = 240;

/** Every atomicity violation in a criterion spec, as human-readable strings. Empty array = clean. */
export function atomicityViolations(spec) {
  const v = [];
  const text = typeof spec?.criterion === 'string' ? spec.criterion.trim() : '';

  if (!spec || typeof spec !== 'object') { v.push('criterion spec must be an object'); return v; }
  if (typeof spec.id !== 'string' || !ID_RE.test(spec.id)) v.push('id must match AAA-00 (3-6 uppercase letters, dash, two digits)');
  if (!AXIS_KEYS.includes(spec.axis)) v.push(`axis must be one of: ${AXIS_KEYS.join(', ')}`);
  if (typeof spec.assess !== 'function') v.push('assess must be a function (artifact) => { verdict, evidence }');
  if (typeof spec.why !== 'string' || spec.why.trim().length < 20) v.push('why must state, in at least 20 characters, the failure this criterion was written from');

  if (!text) { v.push('criterion text is required'); return v; }
  if (text.length < MIN_LEN) v.push(`criterion text must be at least ${MIN_LEN} characters`);
  if (text.length > MAX_LEN) v.push(`criterion text must be at most ${MAX_LEN} characters — a longer one is carrying more than one claim`);
  // one sentence: a full stop is allowed only as the final character
  if (text.slice(0, -1).includes('. ')) v.push('criterion text must be a single sentence — two sentences are two criteria');
  if (COMPOUND.test(text)) v.push('criterion text joins two clauses ("and" / ";") — split it into two criteria');
  const vague = text.match(VAGUE);
  if (vague) v.push(`criterion text uses the grader-dependent word "${vague[0]}" — replace it with the observable property meant`);
  const ext = text.match(EXTERNAL);
  if (ext) v.push(`criterion text appeals to outside knowledge ("${ext[0]}") — it must be decidable from the artifact alone`);
  return v;
}

/**
 * Define a criterion. Throws on any atomicity violation — this is the enforcement point, and the
 * reason a konomi rubric cannot quietly accumulate soft criteria the way a document-based one does.
 */
// ⚑ THE MARK OF A CRITERION THAT WAS ACTUALLY CHECKED.
//
// A Symbol, not a boolean or a string, and deliberately not exported: it cannot be typed into an
// object literal, cannot survive JSON, and cannot be set by anything outside this module. It is the
// difference between "this object looks like a criterion" and "this object went through the check".
const VETTED = Symbol('atomicity-checked');

export function defineCriterion(spec) {
  const v = atomicityViolations(spec);
  if (v.length) throw new Error(`criterion ${spec?.id || '(no id)'} is not atomic:\n  - ${v.join('\n  - ')}`);
  return Object.freeze({
    id: spec.id, axis: spec.axis, criterion: spec.criterion.trim(), why: spec.why.trim(),
    core: spec.core === true, assess: spec.assess,
    [VETTED]: true,
  });
}

// ── rubric assembly ─────────────────────────────────────────────────────────────────────────

/** A stable content address for the rubric's shape. Two rubrics that grade alike share it. */
export function fingerprint(criteria) {
  const shape = criteria
    .map(c => `${c.id}|${c.axis}|${c.core ? 1 : 0}|${c.criterion}`)
    .sort()
    .join('\n');
  // FNV-1a, 64-bit, as hex — deterministic across platforms and dependency-free.
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n, mask = 0xffffffffffffffffn;
  for (let i = 0; i < shape.length; i++) {
    h = (h ^ BigInt(shape.charCodeAt(i))) & mask;
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}

/** Build a rubric from criterion specs. Rejects duplicate ids — a reused id silently rewrites history. */
export function makeRubric(specs, { name = 'rubric' } = {}) {
  // ⚑ A CRITERION IS ADMITTED BECAUSE IT WAS CHECKED, NOT BECAUSE IT LOOKS CHECKED.
  //
  // This used to skip validation for any spec that had an `assess` function and was frozen — two
  // properties anybody can give an object literal in one line. So a hand-built, hand-frozen object
  // walked straight past defineCriterion's atomicity test, and this repository's headline claim —
  // that a non-atomic criterion cannot enter a rubric at all — was satisfiable by calling
  // Object.freeze. The check it was standing in for is right there and costs nothing to run.
  //
  // Now the only thing that skips re-validation is the mark defineCriterion itself applies, which
  // is a module-private Symbol. Everything else is validated, including things that look the part.
  const criteria = specs.map(s => (s && s[VETTED] === true) ? s : defineCriterion(s));
  const seen = new Set();
  for (const c of criteria) {
    if (seen.has(c.id)) throw new Error(`duplicate criterion id: ${c.id}`);
    seen.add(c.id);
  }
  const byAxis = {};
  for (const a of AXES) byAxis[a.key] = criteria.filter(c => c.axis === a.key);
  return Object.freeze({ name, spec: SPEC_VERSION, criteria: Object.freeze(criteria), byAxis: Object.freeze(byAxis), fingerprint: fingerprint(criteria) });
}

// ── grading ─────────────────────────────────────────────────────────────────────────────────

// Run one criterion, defending against an assess() that returns something unusable. A malformed
// return becomes N/A with the reason recorded, rather than a thrown error that loses the whole grade.
function runOne(c, artifact) {
  let r;
  try { r = c.assess(artifact); }
  catch (e) { return { id: c.id, axis: c.axis, core: c.core, verdict: NA, evidence: `assess threw: ${e && e.message ? e.message : String(e)}`, malformed: true }; }
  if (!r || !VERDICTS.includes(r.verdict)) {
    return { id: c.id, axis: c.axis, core: c.core, verdict: NA, evidence: `assess returned no valid verdict (expected ${VERDICTS.join('/')})`, malformed: true };
  }
  return { id: c.id, axis: c.axis, core: c.core, verdict: r.verdict, evidence: typeof r.evidence === 'string' ? r.evidence : '', note: r.note, malformed: false };
}

/**
 * Grade an artifact. Returns the per-criterion verdicts, the seven-place vector, and the fold
 * number — which carries the whole vector losslessly and can be handed around as one value.
 */
export function grade(rubric, artifact) {
  const verdicts = rubric.criteria.map(c => runOne(c, artifact));
  const vector = emptyState();
  for (const r of verdicts) if (r.verdict === MET) vector[axisOf(r.axis).i] += 1;

  const axes = {};
  for (const a of AXES) {
    const rs = verdicts.filter(r => r.axis === a.key);
    const met = rs.filter(r => r.verdict === MET).length;
    const notMet = rs.filter(r => r.verdict === NOT_MET).length;
    const na = rs.filter(r => r.verdict === NA).length;
    const assessed = met + notMet;
    axes[a.key] = { met, notMet, na, total: rs.length, assessed, ratio: assessed === 0 ? null : met / assessed };
  }

  const n = foldNumber(vector);
  const metTotal = verdicts.filter(r => r.verdict === MET).length;
  const assessedTotal = verdicts.filter(r => r.verdict !== NA).length;
  return {
    rubric: rubric.name, spec: rubric.spec, fingerprint: rubric.fingerprint,
    verdicts, vector, n, grade: n.toString(), glyphs: toGlyphs(vector), axes,
    metTotal, assessedTotal, total: verdicts.length,
    failed: verdicts.filter(r => r.verdict === NOT_MET).map(r => r.id),
  };
}

/** The inverse of the grade. Recovers the exact seven-place vector from the integer alone. */
export function ungrade(n) { return bloomVector(typeof n === 'string' ? BigInt(n) : n); }

/** Human-readable per-axis breakdown recovered from a bare grade number — no other input needed. */
export function explain(n) {
  const v = ungrade(n);
  if (v === null) return null;
  return AXES.map(a => ({ axis: a.key, name: a.name, glyph: a.glyph, met: v[a.i] }));
}

// ── preference pairs · the training signal ──────────────────────────────────────────────────

/**
 * Compare two graded artifacts and emit a preference pair.
 *
 * The written reason is the deliverable, not the score: a pair that says "A > B" teaches far less
 * than one that says "A > B because B failed GRD-01 and CAL-02, and here is the evidence line for
 * each". `reasons` carries the criterion, the axis, and the evidence string the grader recorded.
 * `tie` is reported honestly rather than broken arbitrarily — a forced preference between equals
 * is noise injected straight into training data.
 */
export function preferencePair(rubric, artifactA, artifactB, { labelA = 'A', labelB = 'B' } = {}) {
  const ga = grade(rubric, artifactA), gb = grade(rubric, artifactB);
  const perAxis = AXES.map(a => ({ axis: a.key, name: a.name, a: ga.vector[a.i], b: gb.vector[a.i], delta: ga.vector[a.i] - gb.vector[a.i] }));

  const reasons = [];
  for (const c of rubric.criteria) {
    const ra = ga.verdicts.find(r => r.id === c.id), rb = gb.verdicts.find(r => r.id === c.id);
    if (ra.verdict === rb.verdict) continue;
    if (ra.verdict === NA || rb.verdict === NA) continue;   // differing only by assessability is not a preference
    const winner = ra.verdict === MET ? labelA : labelB;
    const loser = ra.verdict === MET ? labelB : labelA;
    reasons.push({ id: c.id, axis: c.axis, criterion: c.criterion, winner, loser, evidence: (ra.verdict === NOT_MET ? ra : rb).evidence });
  }

  const scoreA = ga.metTotal, scoreB = gb.metTotal;
  const tie = scoreA === scoreB;
  return {
    fingerprint: rubric.fingerprint,
    chosen: tie ? null : (scoreA > scoreB ? labelA : labelB),
    rejected: tie ? null : (scoreA > scoreB ? labelB : labelA),
    tie, margin: Math.abs(scoreA - scoreB),
    grades: { [labelA]: ga.grade, [labelB]: gb.grade },
    perAxis, reasons,
  };
}

export default {
  VERSION, SPEC_VERSION, MET, NOT_MET, NA, VERDICTS, AXES, AXIS_KEYS, axisOf,
  atomicityViolations, defineCriterion, fingerprint, makeRubric, grade, ungrade, explain, preferencePair,
};

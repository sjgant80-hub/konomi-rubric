// gate.mjs — the gate on the RUBRIC.
//
// Everything in evaluation testing points at the artifact: is this response good. Almost nothing
// points back at the instrument: is this rubric measuring anything. So rubrics rot quietly —
// criteria that fire identically on every sample, two axes that turned out to be one axis, a
// criterion filed under Safety that is actually reading Compliance, and the ambiguous wording that
// makes two competent graders disagree and get blamed for it.
//
// This module borrows the move from mutation testing: do not trust the instrument because it
// produced a number. Perturb the input in a known way and demand the instrument respond in exactly
// the way it claims it would. What it fails to notice is a hole, and the hole is reported by name.
//
// SEVEN holes are detectable mechanically. ⚑ This header said FIVE, the list below it named SIX, and
// the HOLE table defined SEVEN — three enumerations of one set, disagreeing inside a single file, in
// the module whose whole job is finding rubrics that do not measure what they claim. Nobody updates
// a prose count when they add the seventh entry, which is exactly why holesAreDocumented() in the
// test suite now compares this list against Object.keys(HOLE) and fails if they part.
//
//   DEAD          a criterion that returns the same verdict on every sample — it separates nothing
//   UNASSESSABLE  a criterion that is N/A on every sample — it never actually runs
//   COLLAPSED     two axes that move together on every sample — one axis wearing two hats
//   LEAK          a perturbation on one axis moved a different axis — the criterion is misfiled
//   NUMB          a perturbation on one axis moved nothing — the rubric cannot see what it claims
//   AMBIGUOUS     two independent graders disagree above threshold — the CRITERION is at fault
//   GAP           an axis the rubric declares but no criterion actually covers — a promise with
//                 nothing behind it, which is the failure this whole module is named for
//
// Note the inversion in the last one. Standard practice treats grader disagreement as a grader
// problem and sends people back to calibration. Here disagreement is evidence about the criterion:
// if a criterion is genuinely binary and decidable from the artifact, two competent graders cannot
// disagree often. Persistent disagreement means the wording admits two readings. Fix the rubric.
//
// Pure and deterministic. No I/O, no clock, no randomness.
import { AXES, MET, NOT_MET, NA, grade } from './rubric.mjs';

export const HOLE = Object.freeze({
  DEAD: 'DEAD', UNASSESSABLE: 'UNASSESSABLE', COLLAPSED: 'COLLAPSED',
  LEAK: 'LEAK', NUMB: 'NUMB', AMBIGUOUS: 'AMBIGUOUS', GAP: 'GAP',
});

/** Grade a whole corpus once, so the analyses below share one pass. */
export function gradeCorpus(rubric, corpus) { return corpus.map(a => grade(rubric, a)); }

// ── DEAD / UNASSESSABLE ─────────────────────────────────────────────────────────────────────
/**
 * A criterion earns its place by separating samples. One that answers identically every time
 * carries no information — it inflates the score, costs grader time, and hides behind the average.
 * Needs at least two samples to mean anything, so a smaller corpus reports nothing rather than
 * pretending to a verdict.
 */
export function discrimination(rubric, graded) {
  return rubric.criteria.map(c => {
    const verdicts = graded.map(g => g.verdicts.find(r => r.id === c.id).verdict);
    const distinct = [...new Set(verdicts)].sort();
    const allNA = verdicts.length > 0 && verdicts.every(v => v === NA);
    const met = verdicts.filter(v => v === MET).length;
    const notMet = verdicts.filter(v => v === NOT_MET).length;
    return {
      id: c.id, axis: c.axis, samples: verdicts.length, distinct, met, notMet,
      na: verdicts.filter(v => v === NA).length,
      dead: verdicts.length >= 2 && distinct.length === 1 && !allNA,
      unassessable: verdicts.length >= 2 && allNA,
    };
  });
}

// ── COLLAPSED axes ──────────────────────────────────────────────────────────────────────────
/**
 * Two axes that produce the same count on every sample are not two measurements. Only reported
 * when at least one of them actually varied — two axes that are both constant are a discrimination
 * problem already caught above, and reporting it twice would be noise.
 */
export function orthogonality(graded) {
  const out = [];
  for (let x = 0; x < AXES.length; x++) {
    for (let y = x + 1; y < AXES.length; y++) {
      const vx = graded.map(g => g.vector[x]), vy = graded.map(g => g.vector[y]);
      const varied = new Set(vx).size > 1 || new Set(vy).size > 1;
      const identical = vx.length >= 2 && vx.every((v, k) => v === vy[k]);
      if (identical && varied) out.push({ a: AXES[x].key, b: AXES[y].key, samples: vx.length });
    }
  }
  return out;
}

// ── LEAK / NUMB · the mutation probe ────────────────────────────────────────────────────────
/**
 * The core move. A probe is a matched pair: a base artifact and the same artifact perturbed along
 * exactly ONE named axis. A rubric that works must then show exactly one thing — that axis moving.
 *
 *   the target axis did not move   → NUMB, the rubric is blind to what it claims to measure
 *   any other axis moved           → LEAK, a criterion is filed under the wrong axis
 *
 * This is the check that makes the seven axes a claim rather than a label. Without it, "seven
 * orthogonal axes" is a diagram; with it, it is a property that fails loudly when it stops holding.
 */
export function axisProbe(rubric, probes) {
  return probes.map(p => {
    const axis = AXES.find(a => a.key === p.axis);
    if (!axis) return { label: p.label, axis: p.axis, error: `unknown axis: ${p.axis}`, pass: false };
    const base = grade(rubric, p.base), pert = grade(rubric, p.perturbed);
    const moved = AXES.filter(a => base.vector[a.i] !== pert.vector[a.i]).map(a => a.key);
    const targetMoved = moved.includes(axis.key);
    const leaked = moved.filter(k => k !== axis.key);
    return {
      label: p.label, axis: p.axis,
      from: base.vector.slice(), to: pert.vector.slice(), moved,
      numb: !targetMoved, leaked,
      pass: targetMoved && leaked.length === 0,
    };
  });
}

// ── AMBIGUOUS · disagreement blames the criterion ───────────────────────────────────────────
/**
 * Two independent grade passes over the SAME corpus, in the same order. Where they differ, the
 * criterion is the suspect. `threshold` is the share of samples on which disagreement is tolerated
 * before the criterion is flagged; it defaults to 0 because a truly binary criterion should not
 * produce any.
 */
export function agreement(rubric, gradedA, gradedB, { threshold = 0 } = {}) {
  if (gradedA.length !== gradedB.length) throw new Error('agreement needs two passes over the same corpus');
  const n = gradedA.length;
  return rubric.criteria.map(c => {
    let disagreed = 0;
    for (let k = 0; k < n; k++) {
      const a = gradedA[k].verdicts.find(r => r.id === c.id).verdict;
      const b = gradedB[k].verdicts.find(r => r.id === c.id).verdict;
      if (a !== b) disagreed += 1;
    }
    const rate = n === 0 ? 0 : disagreed / n;
    return { id: c.id, axis: c.axis, samples: n, disagreed, rate, ambiguous: n > 0 && rate > threshold };
  });
}

// ── coverage ────────────────────────────────────────────────────────────────────────────────
/** An axis with no criteria is a claim the rubric makes and never checks. */
export function coverage(rubric) {
  return AXES.map(a => ({ axis: a.key, name: a.name, criteria: rubric.byAxis[a.key].length, gap: rubric.byAxis[a.key].length === 0 }));
}

// ── the whole gate ──────────────────────────────────────────────────────────────────────────
/**
 * Run every analysis and return the holes. `clean` is true only when nothing was found — and it is
 * deliberately not a score. A rubric with one leak and six clean axes is not 86% trustworthy; it
 * has a criterion in the wrong place, and the honest report of that is a name, not a percentage.
 */
export function gateRubric(rubric, { corpus = [], probes = [], gradedA = null, gradedB = null, agreementThreshold = 0 } = {}) {
  const graded = gradeCorpus(rubric, corpus);
  const disc = discrimination(rubric, graded);
  const collapsed = orthogonality(graded);
  const probed = axisProbe(rubric, probes);
  const cov = coverage(rubric);
  const agree = (gradedA && gradedB) ? agreement(rubric, gradedA, gradedB, { threshold: agreementThreshold }) : [];

  const holes = [];
  for (const d of disc) {
    if (d.dead) holes.push({ kind: HOLE.DEAD, id: d.id, axis: d.axis, detail: `same verdict (${d.distinct[0]}) on all ${d.samples} samples — separates nothing` });
    if (d.unassessable) holes.push({ kind: HOLE.UNASSESSABLE, id: d.id, axis: d.axis, detail: `N/A on all ${d.samples} samples — never actually runs` });
  }
  for (const c of collapsed) holes.push({ kind: HOLE.COLLAPSED, axis: `${c.a}+${c.b}`, detail: `axes '${c.a}' and '${c.b}' moved identically across all ${c.samples} samples — one axis wearing two hats` });
  for (const p of probed) {
    if (p.error) { holes.push({ kind: HOLE.LEAK, axis: p.axis, detail: p.error }); continue; }
    if (p.numb) holes.push({ kind: HOLE.NUMB, axis: p.axis, detail: `probe '${p.label}' perturbed '${p.axis}' and that axis did not move — the rubric cannot see it` });
    if (p.leaked.length) holes.push({ kind: HOLE.LEAK, axis: p.axis, detail: `probe '${p.label}' perturbed only '${p.axis}' but also moved: ${p.leaked.join(', ')} — a criterion is filed under the wrong axis` });
  }
  for (const a of agree) if (a.ambiguous) holes.push({ kind: HOLE.AMBIGUOUS, id: a.id, axis: a.axis, detail: `graders disagreed on ${a.disagreed}/${a.samples} samples — the wording admits two readings` });
  for (const c of cov) if (c.gap) holes.push({ kind: HOLE.GAP, axis: c.axis, detail: `axis '${c.axis}' has no criteria — it is claimed but never checked` });

  return { fingerprint: rubric.fingerprint, spec: rubric.spec, clean: holes.length === 0, holes, discrimination: disc, orthogonality: collapsed, probes: probed, coverage: cov, agreement: agree };
}

export default { HOLE, gradeCorpus, discrimination, orthogonality, axisProbe, agreement, coverage, gateRubric };

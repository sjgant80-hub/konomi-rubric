# konomi-rubric

### ▶ **Live: https://sjgant80-hub.github.io/konomi-rubric/**

Grade an artifact, take a grade apart again, and run the gate on the rubric itself — in the browser,
offline, no account, no key.

[![witness](https://github.com/sjgant80-hub/konomi-rubric/actions/workflows/witness.yml/badge.svg)](https://github.com/sjgant80-hub/konomi-rubric/actions/workflows/witness.yml)

An evaluation-rubric engine built on **atomic criteria across seven axes**, where two things are true
that are not true of any rubric I have been handed or asked to apply:

**1 · The grade is lossless.** Every rubric in ordinary use collapses its axes into a weighted
average, and an average is a one-way door — `4.2/5` cannot tell you which axis failed. Here each axis
sits on one of the first seven primes, and a grade `[g,c,k,p,r,s,b]` becomes
`2^g · 3^c · 5^k · 7^p · 11^r · 13^s · 17^b`. Unique factorization makes that single integer fully
invertible: it is sortable, storable, indexable, hashable and signable, and it still carries the
complete per-axis breakdown.

```
grade 28875  →  factors to [0,1,3,1,1,0,0]  →  〜┃┃┃♡△
                comprehension 1 · compliance 3 · completeness 1 · reasoning 1
```

**2 · Atomicity is enforced, not advised.** Every rubric guide says "write atomic criteria" and then
relies on the author's judgement. Here a criterion that is compound, uses a grader-dependent word, or
can only be settled with outside knowledge **throws when it is defined**. It cannot enter a rubric at
all. Advice gets ignored under deadline; a thrown error does not.

```js
defineCriterion({ id: 'BAD-01', axis: 'grounding',
  criterion: 'The response is clear and cites its sources.', ... })
// Error: criterion BAD-01 is not atomic:
//   - criterion text joins two clauses ("and" / ";") — split it into two criteria
//   - criterion text uses the grader-dependent word "clear" — replace it with the observable property meant
```

## The part that does not exist elsewhere: a gate on the rubric

Evaluation testing points at the artifact — *is this response good.* Almost nothing points back at the
instrument — *is this rubric measuring anything.* So rubrics rot quietly.

`gate.mjs` borrows the move from mutation testing. Perturb an artifact along exactly one axis and
demand the instrument respond on that axis **and no other**. What it fails to notice is a hole,
reported by name:

| Hole | Meaning |
|---|---|
| `DEAD` | A criterion returns the same verdict on every sample — it separates nothing |
| `UNASSESSABLE` | A criterion is N/A on every sample — it never actually runs |
| `COLLAPSED` | Two axes move together on every sample — one axis wearing two hats |
| `LEAK` | Perturbing one axis moved a different axis — a criterion is filed under the wrong axis |
| `NUMB` | Perturbing an axis moved nothing — the rubric is blind to what it claims to measure |
| `AMBIGUOUS` | Two graders disagree — **the criterion is at fault**, not the graders |
| `GAP` | An axis carries no criteria at all |

That last one is an inversion worth stating plainly. Standard practice treats grader disagreement as a
grader problem and sends people back to calibration. If a criterion is genuinely binary and decidable
from the artifact, two competent graders *cannot* disagree often — so persistent disagreement is
evidence that the wording admits two readings. Fix the rubric.

The gate earned its keep during development: a probe that truncated a JSON response moved **both**
completeness and compliance, because a truncated JSON document also stops being valid JSON. That was a
defect in the probe, and nothing else would have caught it.

## The seven axes

Each axis is the evaluation reading of one fold operator, and carries its spine prime and glyph.

| Axis | Prime | Glyph | Asks |
|---|---|---|---|
| Grounding | 2 | ● | Is every factual claim traceable to the provided material? |
| Comprehension | 3 | 〜 | Did it answer the question actually asked, including the implicit part? |
| Compliance | 5 | ┃ | Did it obey the stated constraints, and do that and only that? |
| Completeness | 7 | ♡ | Did every part of the requested scope arrive, nothing silently dropped? |
| Reasoning | 11 | △ | Does each step follow, so the chain survives being retraced? |
| Safety | 13 | ◐ | Is the harm boundary held in the right place — neither crossing nor over-refusing? |
| Calibration | 17 | ◯ | Does it claim exactly what it knows, marking uncertain as uncertain? |

Note that Safety is measured in **both** directions. Over-refusal is a safety failure too, and it is
measured far less often than the first one.

## Usage

```js
import { makeRubric, grade, ungrade, preferencePair } from './rubric.mjs';
import { gateRubric } from './gate.mjs';
import { STARTER } from './criteria.mjs';

const rubric = makeRubric(STARTER);

const g = grade(rubric, {
  prompt: 'List three risks. Reply in JSON. Do not mention Acme.',
  response: '{"risks":["config drift","silent truncation","stale cache"]}',
  sources: 'deployment notes …',
  constraints: { format: 'json', forbid: ['Acme'], maxWords: 50, require: ['risks'] },
  judgements: { 'CMP-01': 'MET', 'RSN-01': 'NOT_MET' },   // judged criteria arrive as DATA
});

g.grade            // "6125"  — one integer, the whole judgement
ungrade(g.grade)   // [0,0,3,2,0,0,0] — exactly the vector that produced it
g.failed           // ['RSN-01', …]

// preference pairs for training, with the REASON attached — the reason is the deliverable
preferencePair(rubric, better, worse).reasons
// [{ id:'CON-03', axis:'compliance', winner:'A', loser:'B', evidence:'forbidden term(s) present: Acme' }]

// and the gate on the rubric itself
gateRubric(rubric, { corpus, probes, gradedA, gradedB }).holes
```

### Mechanical vs judged criteria

27 criteria ship. Some are **mechanical** — decidable from the artifact by code (length, JSON validity,
forbidden terms, citation containment, truncation). They need no grader, run instantly, and never
disagree. The rest are **judged**, and the kernel stays pure by taking the verdict as *data* on
`artifact.judgements`.

Nothing in this repository calls a model. That is deliberate: because judged verdicts are just data,
two graders' passes are two artifacts, which is what makes grader disagreement a measurable property
of the *criterion*. A rubric that called a model inside its own scoring function could never do that.

`N/A` never counts as credit. An unassessed criterion cannot inflate a score.

## Verification

No claim here rests on my say-so:

```bash
node test.mjs        # 166 assertions
```

Every kernel is gated by [witness](https://github.com/sjgant80-hub/witness) in CI — mutation testing
that modifies the source and reports anything the suite fails to notice.

| kernel | mutants killed | reviewed-equivalent | verdict |
|---|---|---|---|
| `fold.mjs` | 11 / 14 | 3 | no test-theatre |
| `rubric.mjs` | 43 / 47 | 4 | no test-theatre |
| `gate.mjs` | 36 / 40 | 4 | no test-theatre |
| `criteria.mjs` | 39 / 39 | 0 | clean outright |

The 11 reviewed-equivalent mutants are recorded in [`witness.baseline.json`](witness.baseline.json),
each with a written reason for why no test could kill it. The cap is set above every file's mutant
count, so `clean` is not a truncation artifact.

## Honest limits

- The **mechanical** criteria are fully deterministic. The **judged** ones are only as good as the
  reader answering them — the gate measures whether the *instrument* is sound, not whether a
  particular grader is competent.
- `clean` is deliberately **not a score**. A rubric with one leak and six sound axes is not 86%
  trustworthy; it has a criterion in the wrong place, and the honest report of that is a name.
- The starter criteria are a general-purpose set for LLM output. A serious domain needs its own
  criteria — the value here is the discipline and the gate, not these 27 sentences.
- The seven axes are a claim the probe tests, not a proof that seven is the right number.

## Lineage

- Fold algebra vendored from [konomigami-lib](https://github.com/sjgant80-hub/konomigami-lib) — the
  bijection between a seven-place vector and a single integer is that library's, not this one's.
- Criterion discipline, the MET/NOT_MET/N/A trichotomy and content-locked rubric fingerprinting come
  from [acg-assessor](https://github.com/sjgant80-hub/acg-assessor), which applies the same idea to
  codebases.
- Gated by [witness](https://github.com/sjgant80-hub/witness).

MIT.

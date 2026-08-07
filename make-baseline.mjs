// make-baseline.mjs — build witness.baseline.json from witness's own survivor output.
//
// The snippet must match witness byte-for-byte or the entry silently never applies, so the entries
// are generated from the tool's output rather than retyped. Every reason below is a reviewed
// judgement that the mutant is EQUIVALENT — it cannot change behaviour, so no test could kill it.
// Anything not listed here is a real hole and must be killed with a test instead.
import { readFileSync, writeFileSync } from 'node:fs';

const REASONS = {
  'fold.mjs': {
    '53|< → <=': 'BigInt has no signed zero: at n === 0n the negation branch yields -0n which is === 0n, so widening the comparison selects a different branch with an identical value.',
    '54|< → <=': 'At rem === 1n the mutant returns the zero state immediately; the original falls through, finds no spine prime dividing 1, and returns that same zero state because rem === 1n. Same output on the only differing input.',
    '18|=== → !==': 'The mutated text is inside a comment and has no executable effect.',
  },
  'rubric.mjs': {
    '220|> → >=': 'The mutated text is inside a comment and has no executable effect.',
    '221|> → >=': 'The mutated text is inside a comment and has no executable effect.',
    '244|> → >=': 'This ternary is reached only when `tie` is false, which means scoreA !== scoreB — and on unequal operands > and >= agree.',
    '245|> → >=': 'Same guard as line 244: unreachable when the scores are equal, so the two operators cannot differ here.',
  },
  'gate.mjs': {
    '49|> → >=': '`allNA` is consumed only by `dead` and `unassessable`, both of which additionally require verdicts.length >= 2. With zero samples those are already false, so widening this guard changes no reported field.',
    '69|< → <=': 'With x === AXES.length the inner loop starts at y = x + 1 and its condition is false immediately, so the body never executes.',
    '70|< → <=': 'With y === AXES.length, vy is a column of undefined; `identical` compares real counts against undefined and is false, so the pair is never pushed and AXES[y] is never dereferenced.',
    '72||| → &&': '`varied` is consumed only when `identical` is true, and identical means vx and vy are elementwise equal — so their distinct-value counts are equal and the two operators agree on every reachable input.',
  },
};

const out = [];
for (const [file, reasons] of Object.entries(REASONS)) {
  const stem = file.replace(/\.mjs$/, '');
  const raw = readFileSync(`wit-${stem}.json`, 'utf8');
  const j = JSON.parse(raw.slice(raw.indexOf('{')));
  for (const s of j.survived) {
    const key = `${s.line}|${s.mutation}`;
    const reason = reasons[key];
    if (!reason) { console.error(`NO REASON for ${file} ${key} — refusing to baseline it`); process.exit(1); }
    out.push({ mutation: s.mutation, snippet: s.snippet, reason: `${file}:${s.line} — ${reason}` });
  }
  const unused = Object.keys(reasons).filter(k => !j.survived.some(s => `${s.line}|${s.mutation}` === k));
  if (unused.length) console.error(`stale baseline reasons for ${file}: ${unused.join(', ')}`);
}
writeFileSync('witness.baseline.json', JSON.stringify(out, null, 2) + '\n');
console.log(`wrote witness.baseline.json · ${out.length} reviewed-equivalent entries`);

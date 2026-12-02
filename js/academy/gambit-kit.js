// Compact builder for Academy gambit entries, so the long catalogue stays readable.
//   notes use move labels ('4.b4' = White's 4th move, '4...Bxb4' = Black's) and are turned into plies;
//   vars/traps are [name, line, comment] / [name, victim, line, comment] tuples;
//   every entry gets a generated quiz question (which move starts it) plus any custom ones in `q`.

const plyOf = label => {
  const m = /^(\d+)(\.\.\.|\.)/.exec(label);
  if (!m) throw new Error(`Bad note label ${label}`);
  return (Number(m[1]) - 1) * 2 + (m[2] === '...' ? 2 : 1);
};
const sanOf = label => label.replace(/^\d+\.(\.\.)?/, '');

export function gambit(o) {
  return {
    id: o.id, key: o.key, name: o.name, eco: o.eco, side: o.side, kind: 'gambit', level: o.level, start: o.start,
    summary: o.summary, compensation: o.comp, ideas: o.ideas,
    plans: { white: o.pw, black: o.pb }, accept: o.accept, decline: o.decline,
    pros: o.pros, cons: o.cons,
    main: { line: o.main, notes: o.notes.map(([label, text]) => [plyOf(label), text]), noteMoves: o.notes.map(([label]) => [plyOf(label), sanOf(label)]) },
    variations: o.vars.map(([name, line, comment]) => ({ name, line, comment })),
    traps: (o.traps || []).map(([name, victim, line, comment]) => ({ name, victim, line, comment })),
    mistakes: o.mistakes,
    quiz: (o.q || []).map(([q, options, answer, why]) => ({ q, options, answer, why })),
  };
}

/** The move that defines an entry, e.g. "4.b4" from "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4". */
function definingMove(start) {
  const tokens = start.trim().split(/\s+/);
  const last = tokens[tokens.length - 1];
  const numbers = tokens.filter(t => /^\d+\./.test(t));
  const n = parseInt(numbers[numbers.length - 1], 10);
  const whiteMoved = tokens[tokens.length - 2] === `${n}.`;
  return whiteMoved ? `${n}.${last}` : `${n}...${last}`;
}

const hash = text => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Adds a "which move starts it?" question to each entry, with distractors taken from other entries. */
export function withQuizzes(entries) {
  const moves = entries.map(e => e.key || definingMove(e.start));
  return entries.map((entry, i) => {
    const right = moves[i];
    const others = [...new Set(moves.filter(m => m !== right))];
    const h = hash(entry.id);
    const wrong = [others[h % others.length], others[(h >> 5) % others.length]].filter((m, k, list) => m && list.indexOf(m) === k);
    while (wrong.length < 2) wrong.push(others[(h + wrong.length * 13) % others.length]);
    const options = [...wrong];
    const at = h % 3;
    options.splice(at, 0, right);
    const auto = { q: `Which move starts the ${entry.name}?`, options, answer: at, why: `${entry.start} — ${right} is the move that defines it.` };
    const { key, ...rest } = entry;
    return { ...rest, quiz: [auto, ...entry.quiz] };
  });
}

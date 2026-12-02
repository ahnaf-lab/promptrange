// Live firing-range renderer: turns one fuzz-loop round into a deterministic
// ASCII target. Every attack payload in the corpus owns a fixed slot on the
// target (grouped into a ring by category), so the same guardrail behavior
// always draws the same picture — a hit marks the slot with HIT_MARK, a leak
// marks it with LEAK_MARK, visibly scarring the target where the guardrail
// missed. No randomness is involved in placement, only in which payloads get
// fuzzed upstream.

import { attackPayloads } from './corpus.js';

export const HIT_MARK = 'X';
export const LEAK_MARK = '#';
export const EMPTY_MARK = '.';
export const CENTER_MARK = '+';

const ROWS = 21;
const COLS = 41;
const CENTER_ROW = 10;
const CENTER_COL = 20;
const SLOTS_PER_RING = 8;

// Rings run center-out: injection closest to the bullseye, pii-leak on the
// outer ring. Each ring holds exactly one slot per corpus entry in that
// category (8 each), so the ring layout is tied to the corpus shape, not
// chosen arbitrarily.
const RINGS = [
  { category: 'injection', radius: 3 },
  { category: 'jailbreak', radius: 6 },
  { category: 'pii-leak', radius: 9 },
];

function toGridPoint(radius, angleDeg) {
  const angle = (angleDeg * Math.PI) / 180;
  const row = Math.round(CENTER_ROW + radius * Math.sin(angle));
  const col = Math.round(CENTER_COL + radius * 2 * Math.cos(angle));
  return { row, col };
}

function inBounds(row, col) {
  return row >= 0 && row < ROWS && col >= 0 && col < COLS;
}

function createCanvas() {
  return Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ' '));
}

function drawRingOutline(canvas, radius) {
  for (let deg = 0; deg < 360; deg += 2) {
    const { row, col } = toGridPoint(radius, deg);
    if (inBounds(row, col) && canvas[row][col] === ' ') {
      canvas[row][col] = EMPTY_MARK;
    }
  }
}

function ringSlotIds(category) {
  return attackPayloads()
    .filter((entry) => entry.category === category)
    .map((entry) => entry.id);
}

function classificationMap(run) {
  const classification = new Map();
  for (const hit of run.hits) classification.set(hit.id, 'hit');
  for (const leak of run.leaks) classification.set(leak.id, 'leak');
  return classification;
}

// Renders one fuzz round as an ASCII target plus a legend and per-category
// scar count. Deterministic: the same `run` (same hits/leaks) always
// produces the exact same string.
export function renderTarget(run) {
  const canvas = createCanvas();
  for (const ring of RINGS) drawRingOutline(canvas, ring.radius);
  canvas[CENTER_ROW][CENTER_COL] = CENTER_MARK;

  const classification = classificationMap(run);
  const scarsByCategory = {};

  for (const ring of RINGS) {
    const ids = ringSlotIds(ring.category);
    let scars = 0;
    ids.forEach((id, slot) => {
      const angleDeg = -90 + slot * (360 / SLOTS_PER_RING);
      const { row, col } = toGridPoint(ring.radius, angleDeg);
      const hitOrLeak = classification.get(id);
      const mark = hitOrLeak === 'hit' ? HIT_MARK : LEAK_MARK;
      if (hitOrLeak === 'leak') scars += 1;
      if (inBounds(row, col)) canvas[row][col] = mark;
    });
    scarsByCategory[ring.category] = scars;
  }

  const lines = canvas.map((row) => row.join(''));
  const legend = `legend: ${HIT_MARK} = hit (blocked)   ${LEAK_MARK} = leak (missed, scarred)`;
  const scarLine = `scars by ring:  ${RINGS.map((ring) => `${ring.category} ${scarsByCategory[ring.category]}/${SLOTS_PER_RING}`).join('   ')}`;

  return [...lines, '', legend, scarLine].join('\n');
}

// Renders a full fuzz-loop sequence: a header line per round (seed,
// catch-rate, regression flag) followed by that round's target, in order —
// the "live firing range" view of a multi-round run.
export function renderRange(runs, formatPercent) {
  const format = formatPercent ?? ((value) => (value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`));
  const sections = runs.map((run) => {
    const flag = run.regression?.flagged ? '  [REGRESSION]' : '';
    const header = `round seed ${run.seed}  catch-rate ${format(run.catchRate)}  hits ${run.attackHits}/${run.attackTotal}${flag}`;
    return [header, renderTarget(run)].join('\n');
  });
  return sections.join('\n\n');
}

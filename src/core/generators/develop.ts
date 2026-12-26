import type { Pattern, PatternEvent } from '../pattern/pattern';
import type { Rng } from '../random/rng';
import {
  chordFrame,
  degreeOf,
  densityPenalty,
  isChordTone,
  isRoot,
  meanDegree,
  nearestDegree,
  phraseLength,
  scoreMelody,
  topDegree,
  withDegree,
  type EvolveOptions,
  type PhraseParams,
} from './phraseMelody';

/**
 * Theme development, the way a composer does it: every variation is made from
 * the theme itself, not from the previous variation, so the music can travel
 * far without losing where it came from.
 *
 * Techniques: sequence (the phrase moved up or down), inversion, retrograde,
 * a new ending, ornament, thinning, fragmentation and augmentation. Several
 * variations are written; the one that is most melodic and closest to the
 * requested distance from the theme wins.
 */

export interface DevelopOptions extends EvolveOptions {
  /** 0..1 — how far from the theme. */
  amount: number;
}

const CANDIDATES = 12;

type Technique = 'sequence' | 'invert' | 'retrograde' | 'ending' | 'ornament' | 'thin' | 'fragment' | 'augment';

/** Weight per technique for a small and for a large distance. */
const TECHNIQUES: Record<Technique, { near: number; far: number; changesRhythm: boolean }> = {
  ending: { near: 3, far: 1, changesRhythm: false },
  ornament: { near: 2, far: 1, changesRhythm: true },
  thin: { near: 1.5, far: 1, changesRhythm: true },
  sequence: { near: 1.5, far: 3, changesRhythm: false },
  invert: { near: 0.2, far: 2, changesRhythm: false },
  retrograde: { near: 0.1, far: 1, changesRhythm: false },
  fragment: { near: 0.2, far: 2, changesRhythm: true },
  augment: { near: 0.1, far: 1.5, changesRhythm: true },
};

/** 0..1 — how much two patterns share: half rhythm, half pitch on the same step. */
export function similarity(a: Pattern, b: Pattern): number {
  const overlap = (key: (e: PatternEvent) => string) => {
    const x = new Set(a.events.map(key));
    const y = new Set(b.events.map(key));
    const both = [...x].filter((k) => y.has(k)).length;
    return x.size + y.size === 0 ? 1 : both / (x.size + y.size - both);
  };
  return 0.5 * overlap((e) => String(e.step)) + 0.5 * overlap((e) => `${e.step}:${JSON.stringify(e.pitch)}`);
}

/** Spots that sound like a mistake: the same note three times running, or a leap of a sixth or more. */
function roughness(pattern: Pattern): number {
  const d = pattern.events.map((e) => degreeOf(e) ?? 0);
  let rough = 0;
  for (let i = 1; i < d.length; i++) {
    if (Math.abs(d[i]! - d[i - 1]!) >= 5) rough++;
    if (i > 1 && d[i] === d[i - 1] && d[i] === d[i - 2]) rough++;
  }
  return rough;
}

export function developMelody(theme: Pattern, params: PhraseParams, rng: Rng, stepsPerBar: number, opts: DevelopOptions): Pattern {
  const amount = Math.max(0, Math.min(1, opts.amount));
  if (amount === 0 || theme.events.length < 2) return theme;
  const frame = opts.frame ?? chordFrame();
  const wanted = 1 - amount * (params.rhythmLock ? 0.4 : 0.6);
  const centre = meanDegree(theme) + (opts.lift ?? 0);
  let best = theme;
  let bestScore = -Infinity;
  for (let i = 0; i < CANDIDATES; i++) {
    const candidate = writeVariation(theme, params, rng, stepsPerBar, { ...opts, amount, frame });
    const alike = similarity(theme, candidate);
    if (alike === 1) continue;
    const score =
      scoreMelody(candidate, params, stepsPerBar, frame) -
      6 * Math.abs(alike - wanted) -
      densityPenalty(candidate.events.length, theme.events.length, 0.25) -
      1.5 * Math.max(0, roughness(candidate) - roughness(theme)) -
      0.5 * Math.abs(meanDegree(candidate) - centre) +
      rng.next() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function writeVariation(
  theme: Pattern,
  params: PhraseParams,
  rng: Rng,
  stepsPerBar: number,
  opts: DevelopOptions & Required<Pick<DevelopOptions, 'frame'>>,
): Pattern {
  const { frame, amount } = opts;
  const beat = Math.max(1, Math.round(stepsPerBar / 4));
  const len = theme.lengthSteps;
  const phrase = phraseLength(len, stepsPerBar, frame);
  const count = Math.max(1, Math.floor(len / phrase));
  const themeDegrees = theme.events.map((e) => degreeOf(e) ?? 0);
  const lo = Math.min(0, ...themeDegrees);
  const hi = Math.max(topDegree(params, frame), ...themeDegrees);
  const lastStep = theme.events[theme.events.length - 1]!.step;
  let events = theme.events;

  const names = (Object.keys(TECHNIQUES) as Technique[]).filter((t) => !params.rhythmLock || !TECHNIQUES[t].changesRhythm);
  const weights = names.map((t) => TECHNIQUES[t].near * (1 - amount) + TECHNIQUES[t].far * amount);
  const rounds = 1 + Math.round(amount * 2 * rng.next() + amount);
  for (let r = 0; r < rounds; r++) {
    // The opening phrase carries the identity; it only changes far from home.
    const first = count > 1 && !(amount > 0.6 && rng.chance(amount * 0.5)) ? 1 : 0;
    const index = rng.int(first, count - 1);
    const start = index * phrase;
    const end = index === count - 1 ? len : start + phrase;
    const inside = events.filter((e) => e.step >= start && e.step < end);
    if (inside.length === 0) continue;
    const changed = apply(rng.weighted(names, weights), inside, { start, end, beat, rng });
    events = [...events.filter((e) => e.step < start || e.step >= end), ...changed].sort((a, b) => a.step - b.step);
  }

  // Bring the result back within the rules: in range, chord tones on the beat.
  const original = new Set(theme.events);
  events = events.map((e) => {
    const degree = degreeOf(e);
    if (degree === undefined || original.has(e)) return e;
    let d = degree;
    while (d > hi && d - frame.size >= lo) d -= frame.size;
    while (d < lo && d + frame.size <= hi) d += frame.size;
    d = Math.max(lo, Math.min(hi, d));
    const chord = frame.chordAt(e.step);
    const downbeat = e.step % stepsPerBar === 0;
    if (e.step % beat === 0 && (downbeat ? params.chordToneBias >= 0.5 : rng.chance(params.chordToneBias))) {
      d = nearestDegree(d, (x) => isChordTone(x, chord, frame.size), lo, hi);
    }
    return withDegree(e, d);
  });

  // Half of the variations end with a question (third or fifth), so the theme's return is the answer.
  const last = events[events.length - 1];
  if (last && degreeOf(last) !== undefined && last.step === lastStep && rng.chance(0.5)) {
    const chord = frame.chordAt(last.step);
    const open = (d: number) => isChordTone(d, chord, frame.size) && !isRoot(d, chord, frame.size);
    const asked = withDegree(last, nearestDegree(degreeOf(last)!, open, lo, hi));
    if (asked.pitch.kind === 'keyDegree' && asked.pitch.fit) asked.pitch = { ...asked.pitch, fit: 'tone' };
    events = [...events.slice(0, -1), asked];
  }
  return { lengthSteps: len, events: untangle(events, len) };
}

interface PhraseSpan {
  start: number;
  end: number;
  beat: number;
  rng: Rng;
}

/** Apply one technique to the events of one phrase. */
function apply(technique: Technique, events: PatternEvent[], span: PhraseSpan): PatternEvent[] {
  const { start, end, beat, rng } = span;
  const degrees = events.map((e) => degreeOf(e) ?? 0);
  const move = (by: number) => (e: PatternEvent) => withDegree(e, (degreeOf(e) ?? 0) + by);
  switch (technique) {
    case 'sequence':
      return events.map(move(rng.pick([-2, -1, 1, 2, 2, 3])));
    case 'invert':
      return events.map((e, i) => withDegree(e, 2 * degrees[0]! - degrees[i]!));
    case 'retrograde':
      return events.map((e, i) => withDegree(e, degrees[degrees.length - 1 - i]!));
    case 'ending': {
      // Leave the last notes in the other direction.
      const from = Math.max(0, events.length - Math.max(2, Math.ceil(events.length / 3)));
      const turn = rng.pick([-1, 1]);
      return events.map((e, i) => (i < from ? e : withDegree(e, degrees[i]! + turn * (i - from + 1))));
    }
    case 'ornament': {
      const gapAfter = (i: number) => (events[i + 1]?.step ?? end) - events[i]!.step;
      const long = events.map((_, i) => i).filter((i) => gapAfter(i) >= 2 && i < events.length - 1);
      if (!long.length) return events;
      const i = rng.pick(long);
      const e = events[i]!;
      const half = Math.max(1, Math.floor(gapAfter(i) / 2));
      const to = degrees[i + 1]!;
      const from = degrees[i]!;
      const between = to > from ? from + 1 : to < from ? from - 1 : from + rng.pick([-1, 1]);
      const { condition: _c, ratchet: _r, accent: _a, ...plain } = e;
      const extra = withDegree({ ...plain, step: e.step + half, length: half, velocity: Math.max(1, e.velocity - 12) }, between);
      if (extra.pitch.kind === 'keyDegree') delete (extra.pitch as { fit?: string }).fit;
      return [...events.slice(0, i), { ...e, length: Math.min(e.length, half) }, extra, ...events.slice(i + 1)];
    }
    case 'thin': {
      // Weak notes go first; what is left gets room to ring or a rest.
      const weak = events.filter((e) => e.step % beat !== 0);
      const drop = new Set(weak.filter(() => rng.chance(0.5)));
      const ring = rng.chance(0.5);
      const kept = events.filter((e) => !drop.has(e));
      return kept.map((e, i) => (ring ? { ...e, length: Math.min(beat * 2, (kept[i + 1]?.step ?? end) - e.step) } : e));
    }
    case 'fragment': {
      // The first half of the phrase again, a step higher or lower.
      const half = Math.floor((end - start) / 2 / beat) * beat;
      const head = events.filter((e) => e.step < start + half);
      if (half < beat || head.length < 2) return events;
      const by = rng.pick([-2, -1, 1, 2]);
      return [...head, ...head.filter((e) => e.step + half < end).map((e) => move(by)({ ...e, step: e.step + half }))];
    }
    case 'augment': {
      // The first half at half speed.
      const head = events.filter((e) => e.step < start + (end - start) / 2);
      if (head.length < 2) return events;
      return head.map((e) => ({ ...e, step: start + (e.step - start) * 2, length: e.length * 2 }));
    }
  }
}

/** One note per step, none running into the next; a slide needs a note before it. */
function untangle(events: PatternEvent[], lengthSteps: number): PatternEvent[] {
  const byStep = new Map<number, PatternEvent>();
  for (const e of events) if (e.step < lengthSteps && !byStep.has(e.step)) byStep.set(e.step, e);
  const sorted = [...byStep.values()].sort((a, b) => a.step - b.step);
  return sorted.map((e, i) => {
    const gap = (sorted[i + 1]?.step ?? lengthSteps) - e.step;
    return e.length > gap ? { ...e, length: gap } : e;
  });
}

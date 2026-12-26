import type { Pattern, PatternEvent } from '../pattern/pattern';
import type { Rng } from '../random/rng';
import { humanizeVelocity } from './types';

/**
 * Phrase-based melody writing.
 *
 * Instead of a random walk, a melody is built the way songwriters do it:
 *  - Form: the pattern is split into phrases (usually one bar each) that
 *    follow a song-like plan — A, A' (varied repeat), B (contrast), A''
 *    (repeat with a closing cadence). Repetition is what makes a line
 *    memorable.
 *  - Rhythm: each phrase gets a rhythm made of beat-sized cells, so the
 *    rhythm has a recognisable motif instead of random onsets.
 *  - Pitch: chord tones on strong beats; on weak beats passing and neighbour
 *    tones that move by step and resolve by step; leaps are followed by a
 *    step back the other way (gap fill); the line follows a contour (arch,
 *    rise, fall) with one climax.
 *  - Cadences: phrases end on stable tones; the last phrase lands on the
 *    chord root with a longer note.
 *
 * Several candidates are written and scored on these rules; the best wins.
 *
 * Pitches are degrees relative to the current chord's root, so every chord
 * tone stays a chord tone under whatever chord is playing. A *long line* is
 * written in degrees of the key instead, against the chords it will meet, so
 * it moves by step across chord changes. A MelodyFrame tells the two apart.
 */

/** What a degree means in a melody, and which chord sounds under each step. */
export interface MelodyFrame {
  /** Degrees per octave: 7, or 5 for pentatonic scales. */
  size: number;
  /** Degrees count from the key's root rather than the chord's. */
  key: boolean;
  /** Root of the chord under a pattern step, in this melody's degrees. */
  chordAt(step: number): number;
}

export function chordFrame(size = 7): MelodyFrame {
  return { size, key: false, chordAt: () => 0 };
}

const CHORD_FRAME = chordFrame();

export interface PhraseParams {
  lengthSteps: number;
  density: number;
  rangeDegrees: number;
  maxLeap: number;
  chordToneBias: number;
  rhythmLock: boolean;
  mutation: number;
  velocity: number;
  velocityVariation: number;
}

type Role = 'A' | 'A2' | 'B' | 'A3';
type Contour = 'arch' | 'rise' | 'fall' | 'valley';

/** Onsets within a 4-step beat (scaled for other beat sizes). */
const BEAT_CELLS: readonly (readonly number[])[] = [
  [0],
  [0, 2],
  [0, 3],
  [0, 2, 3],
  [0, 1, 2],
  [0, 1, 2, 3],
  [2],
  [0, 1],
  [3],
  [],
];

const CANDIDATES = 12;
const MUTATION_CANDIDATES = 8;

/** `chord` is the chord's root in the same degrees (0 for chord-relative melodies). */
export function isChordTone(degree: number, chord = 0, size = 7): boolean {
  const d = (((degree - chord) % size) + size) % size;
  return d === 0 || d === 2 || d === 4;
}

export function isRoot(degree: number, chord = 0, size = 7): boolean {
  return (((degree - chord) % size) + size) % size === 0;
}

/** The nearest degree within [lo, hi] that passes `ok` (ties go up). */
export function nearestDegree(degree: number, ok: (d: number) => boolean, lo: number, hi: number): number {
  for (let k = 0; k <= hi - lo; k++) {
    if (degree + k >= lo && degree + k <= hi && ok(degree + k)) return degree + k;
    if (degree - k >= lo && degree - k <= hi && ok(degree - k)) return degree - k;
  }
  return Math.max(lo, Math.min(hi, degree));
}

/** The highest degree a melody may use. A long line needs the whole octave to reach every chord. */
export function topDegree(params: PhraseParams, frame: MelodyFrame): number {
  return Math.max(frame.key ? frame.size - 1 : 3, params.rangeDegrees);
}

/** Length of the phrases a pattern is built from; a long line breathes every two bars. */
export function phraseLength(lengthSteps: number, stepsPerBar: number, frame: MelodyFrame): number {
  const beat = Math.max(1, Math.round(stepsPerBar / 4));
  if (frame.key && lengthSteps >= stepsPerBar * 4) return stepsPerBar * 2;
  if (lengthSteps < stepsPerBar * 2) return Math.max(beat, Math.floor(lengthSteps / 2 / beat) * beat);
  return stepsPerBar;
}

export function generatePhraseMelody(params: PhraseParams, rng: Rng, stepsPerBar: number, frame: MelodyFrame = CHORD_FRAME): Pattern {
  let best: Pattern | undefined;
  let bestScore = -Infinity;
  for (let i = 0; i < CANDIDATES; i++) {
    const candidate = writeMelody(params, rng, stepsPerBar, frame);
    const score = scoreMelody(candidate, params, stepsPerBar, frame) + rng.next() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best!;
}

// ---------------------------------------------------------------- form

interface Segment {
  start: number;
  length: number;
  role: Role;
  final: boolean;
}

function planSegments(lengthSteps: number, stepsPerBar: number, frame: MelodyFrame): Segment[] {
  const segLen = phraseLength(lengthSteps, stepsPerBar, frame);
  const count = Math.max(1, Math.floor(lengthSteps / segLen));
  const roles: Role[] = ['A', 'A2', 'B', 'A3'];
  const segments: Segment[] = [];
  for (let i = 0; i < count; i++) {
    const start = i * segLen;
    const last = i === count - 1;
    segments.push({
      start,
      length: last ? lengthSteps - start : segLen,
      role: count === 1 ? 'A3' : count === 2 ? (i === 0 ? 'A' : 'A3') : count === 3 ? (['A', 'A2', 'A3'] as Role[])[i]! : roles[i % 4]!,
      final: last,
    });
  }
  return segments;
}

// ---------------------------------------------------------------- rhythm

function rhythmFor(length: number, beat: number, density: number, rng: Rng, closing: boolean): number[] {
  const target = Math.max(0.6, Math.min(4, density * 4.4));
  const onsets: number[] = [];
  const beats = Math.max(1, Math.ceil(length / beat));
  for (let b = 0; b < beats; b++) {
    const weights = BEAT_CELLS.map((cell) => {
      const n = cell.length;
      let w = Math.exp(-((n - target) ** 2) / 1.4);
      if (n === 0) w *= 0.35;
      if (b === 0 && cell[0] !== 0) w *= 0.02; // phrases start on the downbeat
      if (cell.length === 1 && cell[0] === 3) w *= 0.5; // anticipation, use sparingly
      return w;
    });
    let cell = rng.weighted(BEAT_CELLS, weights);
    if (closing && b === beats - 1) cell = [0]; // a held note closes the phrase
    for (const o of cell) {
      const step = b * beat + Math.min(beat - 1, Math.round((o * beat) / 4));
      if (step < length && !onsets.includes(step)) onsets.push(step);
    }
  }
  if (!onsets.includes(0)) onsets.unshift(0);
  return onsets.sort((a, b) => a - b);
}

// ---------------------------------------------------------------- pitch

function contourTarget(contour: Contour, t: number, lo: number, hi: number, lift: number): number {
  const span = hi - lo;
  let shape: number;
  switch (contour) {
    case 'arch':
      shape = 0.3 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.1));
      break;
    case 'rise':
      shape = 0.25 + 0.6 * t;
      break;
    case 'fall':
      shape = 0.85 - 0.6 * t;
      break;
    case 'valley':
      shape = 0.7 - 0.45 * Math.sin(Math.PI * t);
      break;
  }
  return Math.max(lo, Math.min(hi, lo + span * shape + lift));
}

interface PitchContext {
  prev?: number;
  prevPrev?: number;
  /** Chord under this note and under the previous one, as degrees of the frame. Default 0. */
  chord?: number;
  prevChord?: number;
  size?: number;
  /** Lowest and highest degree allowed; defaults to 0 and the range. */
  lo?: number;
  hi?: number;
  strong: boolean;
  downbeat: boolean;
  target: number;
  /** Allowed end tones, when this note closes a phrase. */
  endOn?: (d: number) => boolean;
  /** The next note is fixed (e.g. re-pitching inside a phrase). */
  next?: number;
}

export function choosePitch(ctx: PitchContext, params: PhraseParams, rng: Rng): number {
  const { chord = 0, size: octave = 7 } = ctx;
  const lo = ctx.lo ?? 0;
  const hi = ctx.hi ?? Math.max(3, params.rangeDegrees);
  const prevIsTone = ctx.prev !== undefined && isChordTone(ctx.prev, ctx.prevChord ?? chord, octave);
  const maxLeap = Math.max(1, params.maxLeap);
  const candidates: number[] = [];
  const weights: number[] = [];
  for (let d = lo; d <= hi; d++) {
    let w = 1;
    const chordTone = isChordTone(d, chord, octave);
    if (ctx.prev !== undefined) {
      const interval = d - ctx.prev;
      const size = Math.abs(interval);
      if (size > maxLeap) {
        // A cadence may stretch a little to reach its goal tone.
        if (!(ctx.endOn && ctx.endOn(d) && size <= maxLeap + 3)) continue;
        w *= 0.2;
      }
      w *= size === 0 ? 0.18 : size === 1 ? 1 : size === 2 ? 0.7 : size === 3 ? 0.35 : size === 4 ? 0.25 : 0.12;
      const prevInterval = ctx.prevPrev !== undefined ? ctx.prev - ctx.prevPrev : 0;
      // Gap fill: after a leap, step back the other way.
      if (Math.abs(prevInterval) >= 3) w *= Math.sign(interval) === -Math.sign(prevInterval) && size <= 2 ? 3 : 0.25;
      // A non-chord tone resolves by step.
      if (!prevIsTone && size !== 1) w *= 0.05;
      // Not three of the same note in a row.
      if (size === 0 && ctx.prevPrev === ctx.prev) w *= 0.1;
      // Non-chord tones only by step (passing / neighbour tones).
      if (!chordTone && size !== 1) w *= 0.1;
    }
    if (ctx.next !== undefined) {
      const out = Math.abs(ctx.next - d);
      if (out > maxLeap) w *= 0.05;
      if (!chordTone && out !== 1) w *= 0.05;
    }
    if (ctx.strong) w *= chordTone ? 1 : Math.max(0.02, (1 - params.chordToneBias) * 0.4);
    if (ctx.downbeat && params.chordToneBias >= 0.5 && !chordTone) w *= 0.02;
    if (ctx.endOn && !ctx.endOn(d)) continue;
    w *= Math.exp(-((d - ctx.target) ** 2) / (2 * 1.6 ** 2));
    candidates.push(d);
    weights.push(w);
  }
  if (candidates.length === 0) return Math.max(lo, Math.min(hi, ctx.prev ?? 0));
  return rng.weighted(candidates, weights);
}

interface Note {
  step: number;
  degree: number;
}

function pitchLine(
  onsets: number[],
  seg: Segment,
  beat: number,
  params: PhraseParams,
  rng: Rng,
  contour: Contour,
  lift: number,
  frame: MelodyFrame,
  start: { prev?: number; prevPrev?: number; prevChord?: number },
  endOn: ((d: number) => boolean) | undefined,
  keep: number[] = [],
): number[] {
  const hi = topDegree(params, frame);
  const out: number[] = [];
  let { prev, prevPrev, prevChord } = start;
  for (let i = 0; i < onsets.length; i++) {
    let degree: number;
    const local = onsets[i]!;
    const chord = frame.chordAt(seg.start + local);
    if (i < keep.length) {
      degree = keep[i]!;
      // A repeated phrase may meet another chord: its strong notes adapt.
      if (frame.key && local % beat === 0) degree = nearestDegree(degree, (d) => isChordTone(d, chord, frame.size), 0, hi);
    } else {
      const last = i === onsets.length - 1;
      degree = choosePitch(
        {
          prev,
          prevPrev,
          chord,
          prevChord,
          size: frame.size,
          hi,
          strong: local % beat === 0,
          downbeat: local === 0,
          target: contourTarget(contour, onsets.length > 1 ? i / (onsets.length - 1) : 0, 0, hi, lift),
          endOn: last ? endOn : undefined,
        },
        params,
        rng,
      );
    }
    out.push(degree);
    prevPrev = prev;
    prev = degree;
    prevChord = chord;
  }
  return out;
}

function writeMelody(params: PhraseParams, rng: Rng, stepsPerBar: number, frame: MelodyFrame): Pattern {
  const beat = Math.max(1, Math.round(stepsPerBar / 4));
  const hi = topDegree(params, frame);
  const segments = planSegments(params.lengthSteps, stepsPerBar, frame);
  const contours: Contour[] = ['arch', 'rise', 'fall', 'valley'];
  const contourA = rng.weighted(contours, [3, 2, 1.5, 1]);
  const contourB = rng.pick(contours.filter((c) => c !== contourA));

  let rhythmA: number[] | undefined;
  let pitchesA: number[] | undefined;
  const notes: Note[] = [];
  for (const seg of segments) {
    const prev = notes[notes.length - 1]?.degree;
    const prevPrev = notes[notes.length - 2]?.degree;
    const from = { prev, prevPrev, prevChord: notes.length ? frame.chordAt(notes[notes.length - 1]!.step) : undefined };
    // Phrases end on the chord under their last note, which falls in the last beat or so.
    const chord = frame.chordAt(seg.start + seg.length - 1);
    const tone = (d: number) => isChordTone(d, chord, frame.size);
    const open = (d: number) => tone(d) && !isRoot(d, chord, frame.size); // third or fifth: "question"
    const close = (d: number) => isRoot(d, chord, frame.size); // root: "answer"
    const endOn = seg.final ? close : open;
    let onsets: number[];
    let degrees: number[];
    if (seg.role === 'A' || !rhythmA || !pitchesA) {
      onsets = rhythmFor(seg.length, beat, params.density, rng, seg.final);
      degrees = pitchLine(onsets, seg, beat, params, rng, contourA, 0, frame, from, endOn);
      if (seg.role === 'A' || !rhythmA) {
        rhythmA = onsets;
        pitchesA = degrees;
      }
    } else if (seg.role === 'B') {
      onsets = rhythmFor(seg.length, beat, params.density * 1.1, rng, false);
      degrees = pitchLine(onsets, seg, beat, params, rng, contourB, Math.min(2, hi * 0.2), frame, from, tone);
    } else {
      // A2 / A3: same rhythm and opening as A, a new ending.
      onsets = rhythmA.filter((o) => o < seg.length);
      if (seg.final && onsets.length > 1) {
        // Close with a held note in the last beat.
        const lastBeat = Math.floor((seg.length - 1) / beat) * beat;
        onsets = onsets.filter((o) => o < lastBeat);
        onsets.push(lastBeat);
      }
      const keepCount = Math.max(1, Math.ceil(onsets.length / 2));
      degrees = pitchLine(onsets, seg, beat, params, rng, contourA, 0, frame, from, endOn, pitchesA.slice(0, keepCount));
    }
    onsets.forEach((o, i) => notes.push({ step: seg.start + o, degree: degrees[i]! }));
  }

  const events: PatternEvent[] = notes.map((n, i) => {
    const next = notes[i + 1]?.step ?? params.lengthSteps;
    const gap = next - n.step;
    const strong = n.step % beat === 0;
    const bar = n.step % stepsPerBar === 0;
    // Mostly legato; short notes in fast runs stay detached a little.
    let length = gap <= 1 ? 1 : Math.min(gap, beat * 3) * (rng.chance(0.25) ? 0.75 : 1);
    // A long line takes a breath before the next phrase.
    if (frame.key && segments.some((s) => s.start === next) && gap >= beat) length = Math.min(length, gap - beat / 2);
    return {
      step: n.step,
      length,
      velocity: humanizeVelocity(params.velocity, params.velocityVariation, rng, bar ? 12 : strong ? 6 : -4),
      pitch: frame.key ? keyPitch(notes, i, beat, frame, bar && params.chordToneBias >= 0.5) : { kind: 'degree', degree: n.degree, nearest: true },
    };
  });
  return { lengthSteps: params.lengthSteps, events };
}

/**
 * A note of a long line. Strong notes and notes reached by a leap are fitted
 * to the chord at play time, so the line still agrees with the harmony when
 * it comes round over other chords or the progression evolves; passing notes
 * stay as written.
 */
function keyPitch(notes: Note[], i: number, beat: number, frame: MelodyFrame, alwaysFit: boolean): PatternEvent['pitch'] {
  const { step, degree } = notes[i]!;
  const chord = frame.chordAt(step);
  const pitch: PatternEvent['pitch'] = { kind: 'keyDegree', degree, nearest: true };
  if (!isChordTone(degree, chord, frame.size)) return alwaysFit ? { ...pitch, fit: 'tone' } : pitch;
  if (i === notes.length - 1 && isRoot(degree, chord, frame.size)) return { ...pitch, fit: 'root' };
  const before = notes[i - 1]?.degree;
  return step % beat === 0 || before === undefined || Math.abs(degree - before) > 1 ? { ...pitch, fit: 'tone' } : pitch;
}

// ---------------------------------------------------------------- scoring

/** Degree of a melodic event, or undefined for chords and drums. */
export function degreeOf(e: PatternEvent | undefined): number | undefined {
  return e && (e.pitch.kind === 'degree' || e.pitch.kind === 'keyDegree') ? e.pitch.degree : undefined;
}

export function withDegree(e: PatternEvent, degree: number): PatternEvent {
  return e.pitch.kind === 'degree' || e.pitch.kind === 'keyDegree' ? { ...e, pitch: { ...e.pitch, degree } } : e;
}

function degreesOf(pattern: Pattern): number[] {
  return pattern.events.map((e) => degreeOf(e) ?? 0);
}

/** Higher is more melodic. Exported for tests. */
export function scoreMelody(pattern: Pattern, params: PhraseParams, stepsPerBar: number, frame: MelodyFrame = CHORD_FRAME): number {
  const beat = Math.max(1, Math.round(stepsPerBar / 4));
  const d = degreesOf(pattern);
  if (d.length < 2) return -5;
  let score = 0;
  let steps = 0;
  let unresolvedLeaps = 0;
  let repeats = 0;
  for (let i = 1; i < d.length; i++) {
    const iv = d[i]! - d[i - 1]!;
    if (Math.abs(iv) <= 2 && iv !== 0) steps++;
    if (iv === 0) repeats++;
    if (Math.abs(iv) >= 3 && i + 1 < d.length) {
      const back = d[i + 1]! - d[i]!;
      if (!(Math.sign(back) === -Math.sign(iv) && Math.abs(back) <= 2)) unresolvedLeaps++;
    }
  }
  const moves = d.length - 1;
  score += 4 * (1 - Math.abs(steps / moves - 0.7)); // mostly stepwise, some leaps
  score -= 2.5 * (unresolvedLeaps / moves);
  score -= 2 * Math.max(0, repeats / moves - 0.2);
  const strong = pattern.events.filter((e) => e.step % beat === 0);
  const strongOff = strong.filter((e) => degreeOf(e) !== undefined && !isChordTone(degreeOf(e)!, frame.chordAt(e.step), frame.size)).length;
  score -= 3 * params.chordToneBias * (strong.length ? strongOff / strong.length : 0);
  const max = Math.max(...d);
  const min = Math.min(...d);
  const span = max - min;
  score -= span < 3 ? 2 : span > params.rangeDegrees + 1 ? 1 : 0;
  // One clear climax reads better than a ceiling hit over and over.
  const peaks = d.filter((x) => x === max).length;
  score -= peaks > 2 ? 0.4 * (peaks - 2) : 0;
  // A line that comes home.
  if (isRoot(d[d.length - 1]!, frame.chordAt(pattern.events[d.length - 1]!.step), frame.size)) score += 1;
  return score;
}

// ---------------------------------------------------------------- mutation

/** What a melody should stay close to while it changes. */
export interface EvolveOptions {
  frame?: MelodyFrame;
  /** The melody it came from: keeps the number of notes in check. */
  theme?: Pattern;
  /** Move the line up or down by about this many degrees (the song arc). */
  lift?: number;
}

/** Penalty for having many more or fewer notes than the theme. */
export function densityPenalty(notes: number, themeNotes: number, slack: number): number {
  return 8 * Math.max(0, Math.abs(notes - themeNotes) / Math.max(1, themeNotes) - slack);
}

export function meanDegree(pattern: Pattern): number {
  const d = degreesOf(pattern);
  return d.length ? d.reduce((s, x) => s + x, 0) / d.length : 0;
}

/**
 * Evolve a phrase melody without breaking it: several small changes are tried
 * and the most melodic one wins, so a line keeps its quality (and its number
 * of notes) however long it plays.
 */
export function mutatePhraseMelody(pattern: Pattern, params: PhraseParams, rng: Rng, stepsPerBar: number, opts: EvolveOptions = {}): Pattern {
  const frame = opts.frame ?? CHORD_FRAME;
  const theme = opts.theme?.lengthSteps === pattern.lengthSteps ? opts.theme : pattern;
  const centre = meanDegree(theme) + (opts.lift ?? 0);
  const before = JSON.stringify(pattern.events);
  let best = pattern;
  let bestScore = -Infinity;
  for (let i = 0; i < MUTATION_CANDIDATES; i++) {
    const candidate = mutateOnce(pattern, params, rng, stepsPerBar, frame);
    let score = scoreMelody(candidate, params, stepsPerBar, frame) + rng.next() * 0.5;
    score -= densityPenalty(candidate.events.length, theme.events.length, 0.1);
    score -= 0.4 * Math.abs(meanDegree(candidate) - centre);
    if (params.mutation > 0 && JSON.stringify(candidate.events) === before) score -= 6;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

/**
 * One small change: re-pitch a few notes within the rules (respecting both
 * neighbours) and copy each change to the phrases that repeat it, so the form
 * survives. Without rhythm lock, a note is occasionally split (adding a
 * passing/neighbour tone) or a weak note dropped.
 */
function mutateOnce(pattern: Pattern, params: PhraseParams, rng: Rng, stepsPerBar: number, frame: MelodyFrame): Pattern {
  const beat = Math.max(1, Math.round(stepsPerBar / 4));
  const events = pattern.events.map((e) => ({ ...e, pitch: { ...e.pitch } }));
  const segLen = phraseLength(pattern.lengthSteps, stepsPerBar, frame);
  const lastStep = events[events.length - 1]?.step;
  const deg = degreeOf;
  // Written melodies may go below the root or above the range; keep that room.
  const written = degreesOf(pattern);
  const lo = Math.min(0, ...written);
  const hi = Math.max(topDegree(params, frame), ...written);

  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    const old = deg(e);
    if (old === undefined || e.step === lastStep || !rng.chance(params.mutation)) continue;
    const local = e.step % segLen;
    const degree = choosePitch(
      {
        prev: deg(events[i - 1]),
        prevPrev: deg(events[i - 2]),
        next: deg(events[i + 1]),
        chord: frame.chordAt(e.step),
        prevChord: i > 0 ? frame.chordAt(events[i - 1]!.step) : undefined,
        size: frame.size,
        lo,
        hi,
        strong: local % beat === 0,
        downbeat: local === 0,
        target: old,
      },
      params,
      rng,
    );
    if (degree === old) continue;
    // Apply to every phrase that has the same note at the same spot.
    for (const other of events) {
      if (other.step % segLen === local && deg(other) === old && other.step !== lastStep) {
        other.pitch = withDegree(other, degree).pitch;
      }
    }
  }

  if (params.rhythmLock) return { lengthSteps: pattern.lengthSteps, events };

  // Ornament: split a long note with a step towards the next one.
  if (rng.chance(params.mutation)) {
    const long = events.filter((e, i) => e.length >= 2 && i < events.length - 1 && e.step !== lastStep);
    if (long.length) {
      const e = rng.pick(long);
      const i = events.indexOf(e);
      const half = Math.max(1, Math.floor(e.length / 2));
      const from = deg(e) ?? 0;
      const to = deg(events[i + 1]) ?? from;
      const degree = to > from ? from + 1 : to < from ? from - 1 : from + (rng.chance(0.5) ? 1 : -1);
      e.length = half;
      events.splice(i + 1, 0, {
        step: e.step + half,
        length: half,
        velocity: Math.max(1, e.velocity - 10),
        pitch: { kind: frame.key ? 'keyDegree' : 'degree', degree: Math.max(lo, Math.min(hi, degree)), nearest: true },
      });
    }
  }
  // Simplify: drop a weak-position note now and then.
  if (rng.chance(params.mutation * 0.5)) {
    const weak = events.filter((e) => e.step % beat !== 0 && e.step !== lastStep);
    if (weak.length) {
      const e = rng.pick(weak);
      const i = events.indexOf(e);
      const prev = events[i - 1];
      if (prev) prev.length += e.length;
      events.splice(i, 1);
    }
  }
  return { lengthSteps: pattern.lengthSteps, events };
}

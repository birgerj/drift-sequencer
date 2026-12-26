import { developPattern, generatePattern, mutatePattern } from '../generators/registry';
import { conditionMet, type Pattern, type PatternEvent, type Register } from '../pattern/pattern';
import { resolvePitch, type ResolveState } from '../pattern/resolve';
import type { GeneratorContext } from '../generators/types';
import { Rng } from '../random/rng';
import type { HarmonicMoment } from '../theory/harmony';
import type { MidiNote } from '../theory/note';
import type { TrackState } from '../../state/project';

export interface ScheduledNote {
  trackId: string;
  notes: MidiNote[];
  velocity: number;
  /** Duration in steps. */
  length: number;
  /** Number of repeats within the step (1 = a single note). */
  ratchet: number;
  accent: boolean;
  /** This note is slid into from the previous one. */
  slide: boolean;
  /**
   * When the next note slides in, hold this one for this many steps so the
   * two overlap (a 303 slides when notes overlap).
   */
  holdSteps?: number;
  /** Start offset within the global step (0..1), for tracks faster than ×1. */
  offset: number;
  /** Global steps per pattern step (ratchets spread over this). */
  stepScale: number;
}

export const TRACK_RATES = [2, 1, 0.5, 0.25] as const;

export function normalizeRate(rate: number | undefined): number {
  return TRACK_RATES.includes(rate as (typeof TRACK_RATES)[number]) ? (rate as number) : 1;
}

function scaleHold(hold: number | undefined, scale: number): number | undefined {
  return hold === undefined ? undefined : hold * scale;
}

export type PatternChange = 'mutation' | 'theme' | 'recall' | 'develop';

/** What the song arc asks of a change (see engine/arc.ts). */
export interface MutationHints {
  /** Change this many bars after the interval, so tracks take turns. */
  delayBars?: number;
  /** 0..1 — how far a variation may go and how high it lies; undefined without an arc. */
  tension?: number;
  depth?: number;
}

/** In theme development, the theme itself moves on every 2 rounds and comes home after 8. */
const THEME_MOVES_EVERY = 2;
const THEME_HOME_EVERY = 8;

/**
 * Live state of one track: its current pattern, its random generator and
 * the resolver memory. Configuration lives in TrackState (the project).
 */
export class TrackRuntime {
  pattern: Pattern;
  private rng: Rng;
  private resolveState: ResolveState = {};
  /** Every pattern this track has played; lets the UI jump back. */
  readonly history: Pattern[] = [];
  /** The pattern a melody keeps coming back to (see TrackState.memory). */
  theme: Pattern;
  /** The very first theme; a developing theme returns to it in the end. */
  private origin: Pattern;
  private mutations = 0;
  private rounds = 0;
  /** A change is due, but waits until the pattern starts again. */
  private pending = false;
  /** The bar being scheduled, to know which chords the next pattern will meet. */
  private bar = 0;
  /** What the last change at a bar boundary was. */
  lastChange: PatternChange = 'mutation';

  constructor(
    public config: TrackState,
    private readonly stepsPerBar: number,
    /** The harmony at an absolute bar, for melodies written across the chords. */
    private readonly harmonyAt?: (bar: number) => HarmonicMoment,
  ) {
    this.rng = new Rng(config.seed);
    this.pattern = config.userPattern ?? generatePattern(config.generator, this.ctx());
    this.theme = this.pattern;
    this.origin = this.pattern;
    this.history.push(this.pattern);
  }

  /** Replace the pattern with one the user edited. */
  setPattern(pattern: Pattern): void {
    this.pattern = pattern;
    this.startFrom(pattern);
  }

  /** Throw away the pattern and generate a new one (new seed). */
  regenerate(seed: number = Math.floor(Math.random() * 2 ** 32)): void {
    this.config = { ...this.config, seed };
    this.rng = new Rng(seed);
    this.resolveState = {};
    this.pattern = generatePattern(this.config.generator, this.ctx());
    this.startFrom(this.pattern);
  }

  private startFrom(theme: Pattern): void {
    this.theme = theme;
    this.origin = theme;
    this.mutations = 0;
    this.rounds = 0;
    this.pending = false;
    this.remember(theme);
  }

  private remember(pattern: Pattern): void {
    this.history.push(pattern);
    if (this.history.length > 64) this.history.shift();
  }

  /**
   * Called at every bar; returns true if the pattern changed. A change that is
   * due waits for the pattern to start again, so a phrase is never cut in two.
   */
  maybeMutate(bar: number, hints: MutationHints = {}): boolean {
    this.bar = bar;
    if (this.config.frozen || bar === 0) {
      this.pending = false;
      return false;
    }
    const due = bar - (hints.delayBars ?? 0);
    if (due > 0 && due % Math.max(1, this.config.mutationIntervalBars) === 0) this.pending = true;
    if (!this.pending || !this.startsAt(bar)) return false;
    this.pending = false;
    this.mutations++;
    const next = this.nextPattern(hints);
    if (!next || next === this.pattern || JSON.stringify(next) === JSON.stringify(this.pattern)) return false;
    this.pattern = next;
    this.remember(next);
    return true;
  }

  /** Does the pattern start again at this bar? */
  private startsAt(bar: number): boolean {
    return (bar * this.stepsPerBar * normalizeRate(this.config.rate)) % this.pattern.lengthSteps === 0;
  }

  private nextPattern(hints: MutationHints): Pattern | undefined {
    const { generator, memory } = this.config;
    const every = memory?.every ?? 0;
    const place = every > 0 ? this.mutations % (every + 1) : -1;
    const ctx = this.ctx();
    if (hints.tension !== undefined) ctx.lift = (hints.tension - 0.6) * (hints.depth ?? 0) * 4;

    if (memory && every > 0 && memory.mode === 'develop') {
      if (place === 0) {
        this.rounds++;
        // Over many rounds the theme itself moves on a little, and finally comes home.
        if (this.rounds % THEME_HOME_EVERY === 0) this.theme = this.origin;
        else if (this.rounds % THEME_MOVES_EVERY === 0) this.theme = developPattern(generator, this.theme, this.ctx(), 0.3);
        this.lastChange = 'theme';
        return this.theme;
      }
      // Each variation goes a little further from the theme than the one before.
      const reach = hints.tension === undefined ? 1 : 1 + (hints.tension - 0.6) * (hints.depth ?? 0);
      this.lastChange = 'develop';
      return developPattern(generator, this.theme, ctx, Math.min(1, (place / every) * reach));
    }
    if (memory && place === 0) {
      // Melody memory: come back to something the listener has heard before.
      const earlier = this.history.slice(-16).filter((p) => p !== this.pattern && p.lengthSteps === this.pattern.lengthSteps);
      const back = memory.mode === 'recall' && earlier.length ? earlier[this.rng.int(0, earlier.length - 1)]! : this.theme;
      if (back.lengthSteps !== this.pattern.lengthSteps) return undefined;
      this.lastChange = memory.mode === 'recall' ? 'recall' : 'theme';
      return back;
    }
    this.lastChange = 'mutation';
    return mutatePattern(generator, this.pattern, ctx);
  }

  restore(index: number): void {
    const p = this.history[index];
    if (p) this.pattern = p;
  }

  /** Events of this track's own pattern that start at a global step. */
  eventsAt(globalStep: number): PatternEvent[] {
    const local = globalStep % this.pattern.lengthSteps;
    return this.pattern.events.filter((e) => e.step === local);
  }

  /**
   * Notes to play during one global step (a 16th of the song), resolved
   * against the harmonic moment. With a track speed other than 1, a global
   * step can hold several pattern steps (×2) or none (½, ¼).
   */
  notesAt(globalStep: number, moment: HarmonicMoment): ScheduledNote[] {
    const rate = normalizeRate(this.config.rate);
    if (rate === 1) return this.resolveEvents(this.eventsAt(globalStep), globalStep, moment, this.pattern);
    const out: ScheduledNote[] = [];
    if (rate > 1) {
      for (let k = 0; k < rate; k++) {
        const ps = globalStep * rate + k;
        out.push(...this.resolveEvents(this.eventsAt(ps), ps, moment, this.pattern, 1 / rate, k / rate));
      }
    } else {
      const div = Math.round(1 / rate);
      if (globalStep % div !== 0) return out;
      const ps = globalStep / div;
      out.push(...this.resolveEvents(this.eventsAt(ps), ps, moment, this.pattern, div, 0));
    }
    return out;
  }

  /** Notes of muted drum voices, or undefined when none are muted. */
  private mutedNotes(): Set<number> | undefined {
    const g = this.config.generator;
    if (g.type !== 'drums') return undefined;
    const muted = g.params.voices.filter((v) => v.muted);
    return muted.length ? new Set(muted.map((v) => v.note)) : undefined;
  }

  /** The pattern step playing at a global step (for playheads). */
  patternStepAt(globalStep: number): number {
    return Math.floor(globalStep * normalizeRate(this.config.rate)) % this.pattern.lengthSteps;
  }

  /**
   * Resolve events (this track's, or ones borrowed from another track for a
   * call-and-response answer) in this track's register, applying trig
   * conditions and probability.
   */
  resolveEvents(
    events: readonly PatternEvent[],
    patternStep: number,
    moment: HarmonicMoment,
    source?: Pattern,
    /** Global steps per pattern step (2 at half speed). */
    scale = 1,
    /** Start offset within the global step, as a fraction of it. */
    offset = 0,
  ): ScheduledNote[] {
    const pass = Math.floor(patternStep / this.pattern.lengthSteps);
    const register = shiftRegister(this.config.register, this.config.octave ?? 0);
    const muted = this.mutedNotes();
    const out: ScheduledNote[] = [];
    for (const ev of events) {
      if (muted && ev.pitch.kind === 'fixed' && muted.has(ev.pitch.note)) continue;
      if (ev.condition && !conditionMet(ev.condition, pass)) continue;
      if (ev.probability !== undefined && !this.rng.chance(ev.probability)) continue;
      out.push({
        trackId: this.config.id,
        notes: resolvePitch(ev.pitch, moment, register, this.resolveState),
        velocity: ev.velocity,
        length: ev.length * scale,
        ratchet: Math.max(1, Math.min(4, Math.round(ev.ratchet ?? 1))),
        accent: !!ev.accent,
        slide: !!ev.slide,
        holdSteps: source ? scaleHold(slideHold(source, ev), scale) : undefined,
        offset,
        stepScale: scale,
      });
    }
    return out;
  }

  /**
   * Bass lead-in: turn the last note before a chord change into a scale step
   * next to the coming root, so the line walks into the new chord.
   */
  leadInto(notes: ScheduledNote[], next: HarmonicMoment): ScheduledNote[] {
    const register = shiftRegister(this.config.register, this.config.octave ?? 0);
    const root = resolvePitch({ kind: 'chordTone', index: 0, octave: 0 }, next, register, {})[0]!;
    return notes.map((n) => {
      const now = n.notes[0];
      if (now === undefined || n.notes.length > 1) return n;
      const near = (dir: 1 | -1) => [1, 2, 3, 4].map((d) => root + dir * d).find((x) => next.scale.contains(x));
      const steps = [near(-1), near(1)].filter((x): x is MidiNote => x !== undefined && x >= register.low && x <= register.high);
      if (steps.length === 0) return n;
      const best = steps.reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) ? b : a));
      return { ...n, notes: [best] };
    });
  }

  private ctx(): GeneratorContext {
    const ctx: GeneratorContext = { rng: this.rng, stepsPerBar: this.stepsPerBar, theme: this.theme };
    const harmonyAt = this.harmonyAt;
    if (harmonyAt) {
      const rate = normalizeRate(this.config.rate);
      ctx.scaleSize = harmonyAt(this.bar).scale.size;
      // The pass of the pattern that is playing (or starts) at this bar.
      const length = this.config.generator.params.lengthSteps;
      const from = this.bar * this.stepsPerBar * rate;
      const pass = from - (from % length);
      ctx.chordAt = (step) => harmonyAt(Math.floor((pass + step) / rate / this.stepsPerBar)).chord.degree;
    }
    return ctx;
  }
}

/** Move a register up or down by whole octaves (drum notes are fixed and unaffected). */
export function shiftRegister(register: Register, octaves: number): Register {
  if (!octaves) return register;
  const d = Math.round(octaves) * 12;
  const low = Math.max(0, register.low + d);
  const high = Math.min(127, register.high + d);
  return { baseOctave: register.baseOctave + Math.round(octaves), low, high: Math.max(low + 11, high) };
}

/**
 * If the next note after `ev` slides in, the steps until it starts (so this
 * note can be held into it); otherwise undefined.
 */
export function slideHold(pattern: Pattern, ev: PatternEvent): number | undefined {
  if (ev.pitch.kind === 'fixed') return undefined;
  const len = pattern.lengthSteps;
  let next: PatternEvent | undefined;
  let best = Infinity;
  for (const e of pattern.events) {
    if (e === ev || e.pitch.kind === 'fixed') continue;
    const d = (((e.step - ev.step) % len) + len) % len || len;
    if (d < best) {
      best = d;
      next = e;
    }
  }
  return next?.slide ? best : undefined;
}

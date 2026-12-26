import { describe, expect, it } from 'vitest';
import { applyArc, restingTrack, tensionAt, type SongArc } from '../src/core/engine/arc';
import { LookaheadScheduler, type TimerHost } from '../src/core/engine/scheduler';
import { Sequencer } from '../src/core/engine/sequencer';
import { TrackRuntime, type ScheduledNote } from '../src/core/engine/trackRuntime';
import { similarity } from '../src/core/generators/develop';
import { isChordTone, scoreMelody } from '../src/core/generators/phraseMelody';
import { defaultConfig, developPattern, generatePattern, mutatePattern, type GeneratorConfig } from '../src/core/generators/registry';
import type { TrackType } from '../src/core/generators/types';
import { turnVoicing } from '../src/core/pattern/resolve';
import { Rng } from '../src/core/random/rng';
import { Harmony } from '../src/core/theory/harmony';
import { Scale } from '../src/core/theory/scale';
import { RecordingOutput, StaticPortResolver } from '../src/io/midi/output';
import type { MemorySettings, ProjectState, TrackState } from '../src/state/project';
import { decodeShare, encodeShare } from '../src/state/share';
import { createProject, createTrack } from '../src/state/templates';

const harmony = new Harmony(new Scale(9, 'aeolian'), [0, 5, 2, 6].map((degree) => ({ degree, bars: 2 })));
const seeds = Array.from({ length: 25 }, (_, i) => i + 1);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

function config(type: TrackType, params: Record<string, unknown> = {}): GeneratorConfig {
  const c = defaultConfig(type);
  return { ...c, params: { ...c.params, ...params } } as GeneratorConfig;
}

function runtime(generator: GeneratorConfig, seed: number, memory?: MemorySettings, extra: Partial<TrackState> = {}, h = harmony) {
  const track = createTrack({ name: 'T', color: '#fff', type: generator.type, output: { portName: 'T', channel: 1 }, mutationIntervalBars: 4, memory });
  return new TrackRuntime({ ...track, generator, seed, ...extra }, 16, (bar) => h.at(bar));
}

describe('long evolution', () => {
  it('melodies keep their quality and number of notes over hundreds of changes', () => {
    const ctx = (seed: number) => ({ rng: new Rng(seed), stepsPerBar: 16 });
    const c = config('motif', { lengthSteps: 64 });
    const start: number[] = [];
    const end: number[] = [];
    const growth: number[] = [];
    for (const seed of seeds.slice(0, 10)) {
      const x = ctx(seed);
      const theme = generatePattern(c, x);
      let p = theme;
      for (let i = 0; i < 100; i++) p = mutatePattern(c, p, { ...x, theme });
      if (c.type !== 'motif') return;
      start.push(scoreMelody(theme, c.params, 16));
      end.push(scoreMelody(p, c.params, 16));
      growth.push(p.events.length / theme.events.length);
    }
    expect(mean(end)).toBeGreaterThan(mean(start) - 0.3);
    expect(Math.max(...growth)).toBeLessThan(1.35);
    expect(mean(growth)).toBeLessThan(1.15);
  });

  it('arpeggios stay on their ladder', () => {
    const c = config('arp');
    const ctx = { rng: new Rng(4), stepsPerBar: 16 };
    let p = generatePattern(c, ctx);
    for (let i = 0; i < 200; i++) p = mutatePattern(c, p, ctx);
    for (const e of p.events) if (e.pitch.kind === 'chordTone') expect(e.pitch.octave * 3 + e.pitch.index).toBeLessThanOrEqual(5);
  });

  it('pentatonic melodies end on the root and put chord tones on the beat', () => {
    for (const seed of seeds) {
      const p = generatePattern(config('motif', { lengthSteps: 64 }), { rng: new Rng(seed), stepsPerBar: 16, scaleSize: 5 });
      const last = p.events[p.events.length - 1]!;
      expect(last.pitch.kind === 'degree' && last.pitch.degree % 5).toBe(0);
      const down = p.events.filter((e) => e.step % 16 === 0);
      expect(down.filter((e) => e.pitch.kind === 'degree' && isChordTone(e.pitch.degree, 0, 5)).length / down.length).toBeGreaterThan(0.7);
    }
  });

  it('a change waits until the pattern starts again', () => {
    const rt = runtime(config('motif', { lengthSteps: 64 }), 1, undefined, { mutationIntervalBars: 1, rate: 0.5 });
    // 64 steps at half speed last 8 bars.
    const changed = Array.from({ length: 33 }, (_, bar) => bar).filter((bar) => rt.maybeMutate(bar));
    expect(changed.length).toBeGreaterThan(0);
    for (const bar of changed) expect(bar % 8).toBe(0);
  });
});

describe('theme development', () => {
  it('goes further from the theme step by step, and is reproducible', () => {
    const near: number[] = [];
    const far: number[] = [];
    for (const seed of seeds) {
      const make = (amount: number) => {
        const ctx = { rng: new Rng(seed), stepsPerBar: 16 };
        const theme = generatePattern(config('motif', { lengthSteps: 64 }), ctx);
        return { theme, next: developPattern(config('motif', { lengthSteps: 64 }), theme, ctx, amount) };
      };
      const a = make(0.3);
      const b = make(1);
      expect(make(1).next).toEqual(b.next);
      near.push(similarity(a.theme, a.next));
      far.push(similarity(b.theme, b.next));
    }
    expect(mean(near)).toBeGreaterThan(mean(far) + 0.15);
    expect(mean(far)).toBeGreaterThan(0.25);
  });

  it('keeps every note in the pattern, in range and without overlaps', () => {
    for (const seed of seeds) {
      const ctx = { rng: new Rng(seed), stepsPerBar: 16 };
      const c = config('motif', { lengthSteps: 32, style: seed % 2 ? 'phrase' : 'line' });
      const theme = generatePattern(c, ctx);
      const p = developPattern(c, theme, ctx, 1);
      p.events.forEach((e, i) => {
        expect(Number.isInteger(e.step)).toBe(true);
        expect(e.step + e.length).toBeLessThanOrEqual(p.events[i + 1]?.step ?? 32);
        const d = e.pitch.kind === 'degree' || e.pitch.kind === 'keyDegree' ? e.pitch.degree : NaN;
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(7);
      });
    }
  });

  it('respects rhythm lock, and Mutation at 0 means no change', () => {
    const ctx = { rng: new Rng(2), stepsPerBar: 16 };
    const locked = config('motif', { rhythmLock: true });
    const theme = generatePattern(locked, ctx);
    for (let i = 0; i < 10; i++) expect(developPattern(locked, theme, ctx, 1).events.map((e) => e.step)).toEqual(theme.events.map((e) => e.step));
    expect(developPattern(config('motif', { mutation: 0 }), theme, ctx, 1)).toBe(theme);
  });

  it('returns to the theme each round, moves the theme slowly, and comes home after 8 rounds', () => {
    const rt = runtime(config('motif'), 6, { every: 3, mode: 'develop' });
    const origin = rt.pattern;
    const themes: unknown[] = [];
    const heard = new Set<string>();
    for (let bar = 0; bar <= 4 * 4 * 8; bar++) {
      if (!rt.maybeMutate(bar)) continue;
      heard.add(JSON.stringify(rt.pattern.events));
      if (rt.lastChange === 'theme') themes.push(rt.pattern);
      else expect(rt.lastChange).toBe('develop');
    }
    expect(themes[0]).toBe(origin);
    expect(themes[1]).not.toBe(origin);
    expect(themes[themes.length - 1]).toBe(origin);
    expect(heard.size).toBeGreaterThan(15);
  });
});

describe('long lines', () => {
  it('fit every chord they meet and move more smoothly across chord changes', () => {
    const play = (style: string) => {
      const jumps: number[] = [];
      let strong = 0;
      let off = 0;
      for (const seed of seeds) {
        const rt = runtime(config('motif', { style, lengthSteps: 128 }), seed);
        let last: number | undefined;
        for (let step = 0; step < 128; step++) {
          const moment = harmony.at(step >> 4);
          for (const n of rt.notesAt(step, moment)) {
            const note = n.notes[0]!;
            expect(harmony.scale.contains(note)).toBe(true);
            if (step % 4 === 0) {
              strong++;
              if (!moment.chord.contains(note)) off++;
            }
            if (last !== undefined) jumps.push(Math.abs(note - last));
            last = note;
          }
        }
      }
      return { big: jumps.filter((j) => j >= 8).length / jumps.length, off: off / strong };
    };
    const line = play('line');
    expect(line.big).toBeLessThan(play('phrase').big);
    expect(line.big).toBeLessThan(0.05);
    expect(line.off).toBeLessThan(0.1);
  });

  it('stay on the chords when the progression changes underneath', () => {
    const other = new Harmony(harmony.scale, [3, 4, 1, 0].map((degree) => ({ degree, bars: 2 })));
    for (const seed of seeds) {
      const rt = runtime(config('motif', { style: 'line', lengthSteps: 128, chordToneBias: 1 }), seed);
      for (let step = 0; step < 128; step += 16) {
        const moment = other.at(step >> 4);
        for (const n of rt.notesAt(step, moment)) expect(moment.chord.contains(n.notes[0]!)).toBe(true);
      }
    }
  });
});

describe('bass and chords', () => {
  it('a groove repeats its rhythm in every bar and keeps doing so', () => {
    for (const seed of seeds) {
      const c = config('bass', { lengthSteps: 64 });
      const ctx = { rng: new Rng(seed), stepsPerBar: 16 };
      let p = generatePattern(c, ctx);
      for (let i = 0; i < 5; i++) p = mutatePattern(c, p, ctx);
      const bar = (b: number) => p.events.filter((e) => e.step >> 4 === b).map((e) => e.step % 16);
      expect(bar(1)).toEqual(bar(0));
      expect(bar(2)).toEqual(bar(0));
      expect(p.events[0]!.step).toBe(0);
    }
  });

  it('lead-ins step into the next root', () => {
    const rt = runtime(config('bass'), 1, undefined, { register: { baseOctave: 1, low: 28, high: 52 } });
    const note: ScheduledNote = { trackId: 'T', notes: [33], velocity: 90, length: 1, ratchet: 1, accent: false, slide: false, offset: 0, stepScale: 1 };
    // Next chord is F: step in from E or G.
    expect([4, 7]).toContain(rt.leadInto([note], harmony.at(2))[0]!.notes[0]! % 12);
  });

  it('chords turn over within the register', () => {
    const register = { baseOctave: 3, low: 52, high: 76 };
    expect(turnVoicing([57, 60, 64], 1, register)).toEqual([60, 64, 69]);
    expect(turnVoicing([57, 60, 64], -1, register)).toEqual([52, 57, 60]);
    expect(turnVoicing([66, 69, 73], 1, register)).toEqual([66, 69, 73]);
  });
});

describe('song arc', () => {
  const arc: SongArc = { enabled: true, bars: 64, depth: 1 };

  it('rises to one peak and comes down', () => {
    const t = Array.from({ length: 65 }, (_, bar) => tensionAt(arc, bar));
    const peak = t.indexOf(Math.max(...t));
    expect(peak).toBeGreaterThan(40);
    expect(peak).toBeLessThan(50);
    for (let i = 1; i <= 64; i++) if (i <= peak) expect(t[i]!).toBeGreaterThanOrEqual(t[i - 1]!);
    expect(t[64]).toBeCloseTo(t[0]!);
  });

  it('melodic tracks take turns resting at the end', () => {
    expect(restingTrack(arc, 40, 2)).toBe(-1);
    expect(restingTrack(arc, 60, 2)).toBe(0);
    expect(restingTrack(arc, 124, 2)).toBe(1);
    expect(restingTrack(arc, 60, 1)).toBe(-1);
  });

  it('quiet moments are softer and sparser, but beats always play', () => {
    const note: ScheduledNote = { trackId: 'T', notes: [60], velocity: 90, length: 1, ratchet: 1, accent: false, slide: false, offset: 0, stepScale: 1 };
    const count = (tension: number, strong: boolean) =>
      Array.from({ length: 64 }, (_, patternStep) => applyArc([note], { arc, tension, strong, patternStep, seed: 1, drums: false })).flat().length;
    expect(count(0.2, false)).toBeLessThan(count(0.9, false));
    expect(count(0.2, true)).toBe(64);
    const vel = (tension: number) => applyArc([note], { arc, tension, strong: true, patternStep: 0, seed: 1, drums: false })[0]!.velocity;
    expect(vel(0.2)).toBeLessThan(vel(1));
  });

  it('tracks change one after another', () => {
    class FakeTimer implements TimerHost {
      time = 0;
      now = () => this.time;
      setInterval = () => 1;
      clearInterval = () => {};
    }
    const changes = (project: ProjectState) => {
      const timer = new FakeTimer();
      const seq = new Sequencer(project, new StaticPortResolver([new RecordingOutput('x')]), timer);
      const perBar = new Map<number, number>();
      seq.events.on('mutation', ({ bar }) => perBar.set(bar, (perBar.get(bar) ?? 0) + 1));
      seq.start();
      const until = (40 * 4 * 60000) / project.bpm;
      while (timer.time < until) {
        timer.time += 50;
        (seq as unknown as { scheduler: LookaheadScheduler }).scheduler.tick();
      }
      seq.stop();
      return Math.max(...perBar.values());
    };
    const p = createProject('techno');
    expect(changes({ ...p, arc })).toBeLessThan(changes({ ...p, arc: undefined }));
  });

  it('travels with a shared song', async () => {
    const { project } = await decodeShare(await encodeShare({ ...createProject('techno'), arc }));
    expect(project.arc).toEqual(arc);
  });
});

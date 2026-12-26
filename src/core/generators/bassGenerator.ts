import type { Pattern, PatternEvent } from '../pattern/pattern';
import type { Rng } from '../random/rng';
import { trimOverlaps } from './motifGenerator';
import {
  humanizeVelocity,
  isStrongStep,
  type CommonParams,
  type GeneratorContext,
  type PatternGenerator,
} from './types';

export interface BassParams extends CommonParams {
  density: number;
  /** 0..1 chance a note is the fifth instead of the root. */
  fifthChance: number;
  /** 0..1 chance a note jumps up an octave. */
  octaveJumpChance: number;
  /** Prefer off-beat 8ths (house) over on-beat (techno). */
  offbeat: boolean;
  /** One rhythm for every bar, which mutations keep. Off in projects from before it existed. */
  groove?: boolean;
  /** 0..1 chance the last note before a chord change steps towards the next root (applied while playing). */
  approach?: number;
}

export class BassGenerator implements PatternGenerator<BassParams> {
  readonly type = 'bass' as const;

  defaults(): BassParams {
    return {
      lengthSteps: 16,
      density: 0.5,
      fifthChance: 0.25,
      octaveJumpChance: 0.2,
      offbeat: false,
      groove: true,
      approach: 0.4,
      mutation: 0.15,
      velocity: 100,
      velocityVariation: 0.2,
    };
  }

  generate(params: BassParams, ctx: GeneratorContext): Pattern {
    const events: PatternEvent[] = [];
    for (let step = 0; step < params.lengthSteps; step++) {
      const ev = this.eventFor(step, params, ctx);
      if (ev) events.push(ev);
    }
    if (params.groove && params.lengthSteps > ctx.stepsPerBar) return this.repeatBar(events, params, ctx);
    return { lengthSteps: params.lengthSteps, events: trimOverlaps(events, params.lengthSteps) };
  }

  /** The first bar in every bar; the second half of the last bar is free, as a turnaround. */
  private repeatBar(events: PatternEvent[], params: BassParams, ctx: GeneratorContext): Pattern {
    const len = params.lengthSteps;
    const bar = ctx.stepsPerBar;
    const turn = len - Math.floor(bar / 2);
    const riff = events.filter((e) => e.step < bar);
    const out = events.filter((e) => e.step >= turn);
    for (let start = 0; start < len; start += bar) {
      for (const e of riff) if (e.step + start < turn) out.push({ ...e, step: e.step + start });
    }
    return { lengthSteps: len, events: trimOverlaps(out, len) };
  }

  /** New pitches on the same rhythm, in every bar that has the note; now and then a note comes or goes. */
  private mutateGroove(pattern: Pattern, params: BassParams, ctx: GeneratorContext): Pattern {
    const { rng, stepsPerBar } = ctx;
    let events = pattern.events;
    for (let local = 0; local < Math.min(stepsPerBar, pattern.lengthSteps); local++) {
      if (!rng.chance(params.mutation)) continue;
      const here = events.filter((e) => e.step % stepsPerBar === local);
      if (rng.chance(0.2) && local !== 0) {
        const fresh = this.eventFor(local, params, ctx);
        events = events.filter((e) => !here.includes(e));
        if (fresh) for (let s = local; s < pattern.lengthSteps; s += stepsPerBar) events = [...events, { ...fresh, step: s }];
        continue;
      }
      if (here.length === 0) continue;
      const was = JSON.stringify(rng.pick(here).pitch);
      const pitch = this.pitch(local === 0, params, rng);
      events = events.map((e) => (here.includes(e) && JSON.stringify(e.pitch) === was ? { ...e, pitch } : e));
    }
    return { lengthSteps: pattern.lengthSteps, events: trimOverlaps(events, pattern.lengthSteps) };
  }

  mutate(pattern: Pattern, params: BassParams, ctx: GeneratorContext): Pattern {
    if (params.groove) return this.mutateGroove(pattern, params, ctx);
    const byStep = new Map(pattern.events.map((e) => [e.step, e]));
    for (let step = 0; step < pattern.lengthSteps; step++) {
      if (!ctx.rng.chance(params.mutation)) continue;
      const ev = this.eventFor(step, params, ctx);
      if (ev) byStep.set(step, ev);
      else if (step !== 0) byStep.delete(step);
    }
    const events = [...byStep.values()].sort((a, b) => a.step - b.step);
    return { lengthSteps: pattern.lengthSteps, events: trimOverlaps(events, pattern.lengthSteps) };
  }

  private eventFor(step: number, params: BassParams, ctx: GeneratorContext): PatternEvent | undefined {
    const { rng, stepsPerBar } = ctx;
    const isDownbeat = step % stepsPerBar === 0;
    const eighth = step % 2 === 0;
    const offbeatEighth = eighth && !isStrongStep(step, stepsPerBar);
    let p = params.density * (eighth ? 1 : 0.35);
    if (params.offbeat) p = offbeatEighth ? Math.min(1, params.density + 0.4) : p * 0.4;
    if (!isDownbeat && !rng.chance(p)) return undefined;
    if (isDownbeat && params.offbeat && !rng.chance(0.5)) return undefined;
    return {
      step,
      length: eighth ? 2 : 1,
      velocity: humanizeVelocity(params.velocity, params.velocityVariation, rng, isDownbeat ? 8 : 0),
      pitch: this.pitch(isDownbeat, params, rng),
    };
  }

  private pitch(isDownbeat: boolean, params: BassParams, rng: Rng): PatternEvent['pitch'] {
    if (isDownbeat) return { kind: 'chordTone', index: 0, octave: 0 };
    const index = rng.chance(params.fifthChance) ? 2 : 0;
    const octave = rng.chance(params.octaveJumpChance) ? 1 : 0;
    return { kind: 'chordTone', index, octave };
  }
}

import type { ScheduledNote } from './trackRuntime';

/**
 * One slow curve all tracks share: the song builds up, peaks and comes down
 * to a quiet moment, then starts again. It shapes loudness, how many notes
 * play, how high the melodies lie and how far they develop.
 */
export interface SongArc {
  enabled: boolean;
  /** Length of one build-up and release. */
  bars: number;
  /** 0..1 — how strongly it is felt. */
  depth: number;
}

export const DEFAULT_ARC: SongArc = { enabled: false, bars: 64, depth: 0.5 };
export const ARC_BARS = [32, 64, 128] as const;

/** Where the peak lies within the arc. */
const PEAK = 0.7;
/** Tension at the start and end of an arc. */
const REST = 0.2;

const smooth = (x: number) => x * x * (3 - 2 * x);

export function arcActive(arc: SongArc | undefined): arc is SongArc {
  return !!arc && arc.enabled && arc.depth > 0;
}

/** Tension (0..1) at a bar. */
export function tensionAt(arc: SongArc, bar: number): number {
  const bars = Math.max(1, arc.bars);
  const x = (((bar % bars) + bars) % bars) / bars;
  return REST + (1 - REST) * (x < PEAK ? smooth(x / PEAK) : smooth(1 - (x - PEAK) / (1 - PEAK)));
}

/** The part of the arc a bar is in, in words. */
export function arcPhase(arc: SongArc, bar: number): 'Building up' | 'Peak' | 'Winding down' {
  const bars = Math.max(1, arc.bars);
  const x = (bar % bars) / bars;
  return x < PEAK - 0.08 ? 'Building up' : x < PEAK + 0.08 ? 'Peak' : 'Winding down';
}

/**
 * Which of `count` melodic tracks rests at this bar: at the end of every arc
 * one of them is silent for a few bars, each time another one. -1 = nobody.
 */
export function restingTrack(arc: SongArc, bar: number, count: number): number {
  if (count < 2) return -1;
  const bars = Math.max(1, arc.bars);
  const rest = Math.min(8, Math.round(bars / 8));
  return bar % bars >= bars - rest ? Math.floor(bar / bars) % count : -1;
}

/** Stable 0..1 value, so the same notes drop out every time a pattern comes round. */
export function stableChance(seed: number, n: number): number {
  let h = Math.imul(seed ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface ArcContext {
  arc: SongArc;
  tension: number;
  /** On a beat: these notes always stay. */
  strong: boolean;
  /** Position in the track's own pattern. */
  patternStep: number;
  seed: number;
  drums: boolean;
}

/** Shape one track's notes for a step: softer and sparser when the arc is low. */
export function applyArc(notes: ScheduledNote[], ctx: ArcContext): ScheduledNote[] {
  const { arc, tension } = ctx;
  const gain = 1 + (tension - 0.6) * arc.depth * 0.4;
  const drop = (1 - tension) * arc.depth * 0.6;
  return notes.flatMap((n, i) => {
    // Slid notes belong together; a groove keeps its hits and only loses ghost notes.
    const loose = !ctx.strong && !n.accent && !n.slide && !n.holdSteps && n.notes.length === 1 && (!ctx.drums || n.velocity < 80);
    if (loose && stableChance(ctx.seed, ctx.patternStep * 8 + i) < drop) return [];
    return [{ ...n, velocity: Math.max(1, Math.min(127, Math.round(n.velocity * gain))) }];
  });
}


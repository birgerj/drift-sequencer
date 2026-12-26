import type { Pattern } from '../pattern/pattern';
import { AcidGenerator, type AcidParams } from './acidGenerator';
import { ArpGenerator, type ArpParams } from './arpGenerator';
import { BassGenerator, type BassParams } from './bassGenerator';
import { ChordGenerator, type ChordParams } from './chordGenerator';
import { DroneGenerator, type DroneParams } from './droneGenerator';
import { DrumGenerator, type DrumParams } from './drumGenerator';
import { MotifGenerator, type MotifParams } from './motifGenerator';
import type { GeneratorContext, TrackType } from './types';

/** A track's generator choice and its parameters, as stored in a project. */
export type GeneratorConfig =
  | { type: 'motif'; params: MotifParams }
  | { type: 'arp'; params: ArpParams }
  | { type: 'bass'; params: BassParams }
  | { type: 'acid'; params: AcidParams }
  | { type: 'chords'; params: ChordParams }
  | { type: 'drone'; params: DroneParams }
  | { type: 'drums'; params: DrumParams };

const generators = {
  motif: new MotifGenerator(),
  arp: new ArpGenerator(),
  bass: new BassGenerator(),
  acid: new AcidGenerator(),
  chords: new ChordGenerator(),
  drone: new DroneGenerator(),
  drums: new DrumGenerator(),
};

export function defaultConfig(type: TrackType): GeneratorConfig {
  switch (type) {
    case 'motif':
      return { type, params: generators.motif.defaults() };
    case 'arp':
      return { type, params: generators.arp.defaults() };
    case 'bass':
      return { type, params: generators.bass.defaults() };
    case 'acid':
      return { type, params: generators.acid.defaults() };
    case 'chords':
      return { type, params: generators.chords.defaults() };
    case 'drone':
      return { type, params: generators.drone.defaults() };
    case 'drums':
      return { type, params: generators.drums.defaults() };
  }
}

export function generatePattern(config: GeneratorConfig, ctx: GeneratorContext): Pattern {
  switch (config.type) {
    case 'motif':
      return generators.motif.generate(config.params, ctx);
    case 'arp':
      return generators.arp.generate(config.params, ctx);
    case 'bass':
      return generators.bass.generate(config.params, ctx);
    case 'acid':
      return generators.acid.generate(config.params, ctx);
    case 'chords':
      return generators.chords.generate(config.params, ctx);
    case 'drone':
      return generators.drone.generate(config.params, ctx);
    case 'drums':
      return generators.drums.generate(config.params, ctx);
  }
}

/**
 * A variation made from the theme rather than from the last pattern, `amount`
 * (0..1) away from it. Phrase melodies are developed; other types get a few
 * mutations in a row, counted from the theme so they never wander off.
 */
export function developPattern(config: GeneratorConfig, theme: Pattern, ctx: GeneratorContext, amount: number): Pattern {
  if (config.type === 'motif' && config.params.style !== 'walk') return generators.motif.develop(theme, config.params, ctx, amount);
  let pattern = theme;
  for (let i = Math.max(1, Math.round(amount * 3)); i > 0; i--) pattern = mutatePattern(config, pattern, ctx);
  return pattern;
}

export function mutatePattern(config: GeneratorConfig, pattern: Pattern, ctx: GeneratorContext): Pattern {
  switch (config.type) {
    case 'motif':
      return generators.motif.mutate(pattern, config.params, ctx);
    case 'arp':
      return generators.arp.mutate(pattern, config.params, ctx);
    case 'bass':
      return generators.bass.mutate(pattern, config.params, ctx);
    case 'acid':
      return generators.acid.mutate(pattern, config.params, ctx);
    case 'chords':
      return generators.chords.mutate(pattern, config.params, ctx);
    case 'drone':
      return generators.drone.mutate(pattern);
    case 'drums':
      return generators.drums.mutate(pattern, config.params, ctx);
  }
}

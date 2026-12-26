import type { TrackType } from '../core/generators/types';

/** What a control is about; the Evolve tab groups its settings by it. */
export type ControlGroup = 'notes' | 'rhythm' | 'dynamics' | 'evolution';

interface ControlBase {
  key: string;
  label: string;
  /** Defaults to the group listed in GROUP_OF, else 'notes'. */
  group?: ControlGroup;
  /** Only shown when this returns true for the current params. */
  when?: (params: Record<string, unknown>) => boolean;
}

export type Control =
  | (ControlBase & { kind: 'range'; min: number; max: number; step: number; format: (v: number) => string })
  | (ControlBase & { kind: 'toggle'; description: string })
  | (ControlBase & { kind: 'choice'; options: { value: string | number; label: string }[] });

/** Group per parameter key (the same key means the same thing in every type). */
const GROUP_OF: Record<string, ControlGroup> = {
  style: 'notes',
  rangeDegrees: 'notes',
  maxLeap: 'notes',
  chordToneBias: 'notes',
  octaveJumpChance: 'notes',
  fifthChance: 'notes',
  octaveUpChance: 'notes',
  octaveDownChance: 'notes',
  noteVariety: 'notes',
  direction: 'notes',
  octaves: 'notes',
  follow: 'notes',
  density: 'rhythm',
  offbeat: 'rhythm',
  groove: 'rhythm',
  approach: 'notes',
  voicing: 'notes',
  slideChance: 'rhythm',
  gate: 'rhythm',
  restChance: 'rhythm',
  rate: 'rhythm',
  pulses: 'rhythm',
  velocity: 'dynamics',
  velocityVariation: 'dynamics',
  accentChance: 'dynamics',
  mutation: 'evolution',
  rhythmLock: 'rhythm',
  ratchetChance: 'evolution',
  conditionChance: 'evolution',
};

export function controlGroup(c: Control): ControlGroup {
  return c.group ?? GROUP_OF[c.key] ?? 'notes';
}

/** How a control is drawn: the widget follows the kind of value. */
export type Widget = 'knob' | 'steps' | 'ladder' | 'pulses' | 'gate' | 'toggle' | 'choice';

export function controlWidget(c: Control): Widget {
  if (c.kind === 'toggle') return 'toggle';
  if (c.kind === 'choice') return 'choice';
  if (c.key === 'rangeDegrees') return 'ladder';
  if (c.key === 'pulses') return 'pulses';
  if (c.key === 'gate') return 'gate';
  // A handful of whole numbers: one button each.
  if (c.step >= 1 && c.max - c.min + 1 <= 8) return 'steps';
  return 'knob';
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const int = (v: number) => String(Math.round(v));
const steps = (v: number) => `${v} steps`;

const mutation: Control = { kind: 'range', key: 'mutation', label: 'Mutation', min: 0, max: 1, step: 0.01, format: pct };
const velocity: Control = { kind: 'range', key: 'velocity', label: 'Velocity', min: 1, max: 127, step: 1, format: int };
const velVar: Control = { kind: 'range', key: 'velocityVariation', label: 'Velocity variation', min: 0, max: 1, step: 0.01, format: pct };

/** Controls per track type. */
export const PARAM_SCHEMA: Record<TrackType, Control[]> = {
  motif: [
    { kind: 'range', key: 'density', label: 'Density', min: 0, max: 1, step: 0.01, format: pct },
    mutation,
    {
      kind: 'choice',
      key: 'style',
      label: 'Melody style',
      options: [
        { value: 'phrase', label: 'Phrases' },
        { value: 'line', label: 'Long line' },
        { value: 'walk', label: 'Random walk' },
      ],
    },
    { kind: 'range', key: 'rangeDegrees', label: 'Range', min: 2, max: 14, step: 1, format: (v) => `${v} degrees` },
    { kind: 'range', key: 'maxLeap', label: 'Max leap', min: 1, max: 7, step: 1, format: steps },
    { kind: 'range', key: 'chordToneBias', label: 'Chord-tone pull', min: 0, max: 1, step: 0.01, format: pct },
    { kind: 'toggle', key: 'rhythmLock', label: 'Rhythm lock', description: 'Keep the rhythm, mutate pitches only' },
    velocity,
    velVar,
  ],
  bass: [
    { kind: 'range', key: 'density', label: 'Density', min: 0, max: 1, step: 0.01, format: pct },
    mutation,
    { kind: 'range', key: 'octaveJumpChance', label: 'Octave jumps', min: 0, max: 1, step: 0.01, format: pct },
    { kind: 'range', key: 'fifthChance', label: 'Fifths', min: 0, max: 1, step: 0.01, format: pct },
    { kind: 'range', key: 'approach', label: 'Lead-ins', min: 0, max: 1, step: 0.01, format: pct },
    { kind: 'toggle', key: 'groove', label: 'Groove', description: 'Keep one rhythm in every bar' },
    { kind: 'toggle', key: 'offbeat', label: 'Offbeat', description: 'House-style offbeat eighths' },
    velocity,
    velVar,
  ],
  acid: [
    { kind: 'range', key: 'accentChance', label: 'Accents', min: 0, max: 1, step: 0.01, format: pct },
    { kind: 'range', key: 'slideChance', label: 'Slides', min: 0, max: 1, step: 0.01, format: pct },
    { kind: 'range', key: 'density', label: 'Density', min: 0.2, max: 1, step: 0.01, format: pct },
    { kind: 'range', key: 'octaveUpChance', label: 'Octave up', min: 0, max: 0.8, step: 0.01, format: pct },
    { kind: 'range', key: 'octaveDownChance', label: 'Octave down', min: 0, max: 0.5, step: 0.01, format: pct },
    { kind: 'range', key: 'noteVariety', label: 'Note variety', min: 2, max: 7, step: 1, format: (v) => `${v} notes` },
    { kind: 'range', key: 'gate', label: 'Gate', min: 0.2, max: 1, step: 0.01, format: pct },
    mutation,
    velocity,
  ],
  arp: [
    {
      kind: 'choice',
      key: 'direction',
      label: 'Direction',
      options: [
        { value: 'up', label: 'Up' },
        { value: 'down', label: 'Down' },
        { value: 'upDown', label: 'Up-down' },
        { value: 'random', label: 'Random' },
      ],
    },
    { kind: 'range', key: 'octaves', label: 'Octaves', min: 1, max: 4, step: 1, format: int },
    { kind: 'range', key: 'restChance', label: 'Rests', min: 0, max: 0.9, step: 0.01, format: pct },
    {
      kind: 'choice',
      key: 'rate',
      label: 'Rate',
      options: [
        { value: 1, label: '1/16' },
        { value: 2, label: '1/8' },
        { value: 4, label: '1/4' },
      ],
    },
    { kind: 'range', key: 'gate', label: 'Gate', min: 0.1, max: 1, step: 0.01, format: pct },
    mutation,
    velocity,
    velVar,
  ],
  chords: [
    {
      kind: 'choice',
      key: 'style',
      group: 'rhythm',
      label: 'Style',
      options: [
        { value: 'sustain', label: 'Sustain' },
        { value: 'pulse', label: 'Pulse' },
      ],
    },
    { kind: 'range', key: 'pulses', label: 'Pulses per bar', min: 1, max: 8, step: 1, format: int, when: (p) => p.style === 'pulse' },
    { kind: 'range', key: 'gate', label: 'Gate', min: 0.1, max: 1, step: 0.01, format: pct },
    mutation,
    { kind: 'range', key: 'voicing', label: 'Voicing changes', min: 0, max: 1, step: 0.01, format: pct },
    velocity,
    velVar,
  ],
  drone: [
    {
      kind: 'choice',
      key: 'follow',
      label: 'Follows',
      options: [
        { value: 'key', label: 'Key root' },
        { value: 'chord', label: 'Chord root' },
      ],
    },
    velocity,
  ],
  drums: [
    mutation,
    { kind: 'range', key: 'ratchetChance', label: 'Ratchets', min: 0, max: 0.5, step: 0.01, format: pct },
    { kind: 'range', key: 'conditionChance', label: 'Conditions', min: 0, max: 0.6, step: 0.01, format: pct },
    velVar,
  ],
};

/** The settings you reach for first, shown on the Evolve tab's "What it plays" card. */
const MAIN: Record<TrackType, string[]> = {
  motif: ['density', 'style'],
  bass: ['density', 'groove'],
  acid: ['density', 'accentChance', 'slideChance'],
  arp: ['direction', 'rate', 'restChance'],
  chords: ['style', 'pulses'],
  drone: ['follow'],
  drums: ['ratchetChance', 'conditionChance'],
};

const visible = (type: TrackType, params: Record<string, unknown>) => PARAM_SCHEMA[type].filter((c) => !c.when || c.when(params));

export function mainControls(type: TrackType, params: Record<string, unknown>): Control[] {
  return MAIN[type].flatMap((key) => visible(type, params).filter((c) => c.key === key));
}

/** Settings of these groups that are not on a main card ("mutation" is on "How it changes"). */
export function moreControls(type: TrackType, params: Record<string, unknown>, groups: ControlGroup[]): Control[] {
  return visible(type, params).filter((c) => c.key !== 'mutation' && !MAIN[type].includes(c.key) && groups.includes(controlGroup(c)));
}

export const TRACK_TYPES: { type: TrackType; label: string; description: string }[] = [
  { type: 'motif', label: 'Motif', description: 'Short theme that slowly mutates' },
  { type: 'arp', label: 'Arpeggio', description: 'Breaks up the current chord' },
  { type: 'bass', label: 'Bass', description: 'Root, fifth and octave' },
  { type: 'acid', label: 'Acid', description: '303 lines: accent, slide, octaves' },
  { type: 'chords', label: 'Chords', description: 'Voice-led chords of the progression' },
  { type: 'drone', label: 'Drone', description: 'Long notes on the root' },
  { type: 'drums', label: 'Drums', description: 'Euclidean voices + step chance' },
];

export function typeLabel(type: TrackType): string {
  return TRACK_TYPES.find((t) => t.type === type)?.label ?? type;
}

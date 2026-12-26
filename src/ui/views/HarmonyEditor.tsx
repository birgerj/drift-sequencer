import type { ChordSize } from '../../core/theory/chord';
import { Chord } from '../../core/theory/chord';
import type { ProgressionStep } from '../../core/theory/harmony';
import { NOTE_NAMES } from '../../core/theory/note';
import { MODES, Scale, type ModeName } from '../../core/theory/scale';
import { useState } from 'preact/hooks';
import { PROGRESSION_STYLES, type ProgressionStyle } from '../../core/theory/progressionGenerator';
import { ARC_BARS, arcActive, DEFAULT_ARC } from '../../core/engine/arc';
import { GenKnob } from '../components/GenControls';
import { More } from '../components/More';
import { Card, Icon, Segmented, Select, Stepper, Toggle } from '../components/controls';
import { useLive, useStore } from '../store';

const MODE_LABELS: Record<ModeName, string> = {
  ionian: 'Major (Ionian)',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  aeolian: 'Minor (Aeolian)',
  locrian: 'Locrian',
  harmonicMinor: 'Harmonic minor',
  melodicMinor: 'Melodic minor',
  majorPentatonic: 'Major pentatonic',
  minorPentatonic: 'Minor pentatonic',
};

/** Common progressions as 0-based degrees. */
const PRESETS: { name: string; degrees: number[] }[] = [
  { name: 'i – VI – III – VII', degrees: [0, 5, 2, 6] },
  { name: 'I – V – vi – IV', degrees: [0, 4, 5, 3] },
  { name: 'i – iv – v – i', degrees: [0, 3, 4, 0] },
  { name: 'ii – V – I', degrees: [1, 4, 0, 0] },
  { name: 'i – VII – VI – VII', degrees: [0, 6, 5, 6] },
  { name: 'I – IV', degrees: [0, 3] },
];

const EVOLVE_MODES = [
  { value: 'vary' as const, label: 'Vary one chord' },
  { value: 'home' as const, label: 'Vary and come home' },
  { value: 'new' as const, label: 'New progression' },
];
const DEFAULT_EVOLVE = { enabled: false, style: 'pop' as ProgressionStyle, everyLoops: 2, mode: 'vary' as const };

const bars = (n: number) => `${n} bar${n === 1 ? '' : 's'}`;

/** Write a new progression, or change a bit of this one. */
function Generate() {
  const s = useStore();
  const evolve = s.project.harmonyEvolve ?? DEFAULT_EVOLVE;
  const [length, setLength] = useState(0);
  return (
    <div class="generate-row">
      <Select
        label="Style"
        value={evolve.style}
        options={PROGRESSION_STYLES.map((x) => ({ value: x.id, label: x.label }))}
        onChange={(style) => s.change((p) => ({ ...p, harmonyEvolve: { ...evolve, style } }))}
      />
      <Select
        label="Number of chords"
        value={length}
        options={[0, 2, 4, 8].map((n) => ({ value: n, label: n ? String(n) : 'Auto' }))}
        onChange={setLength}
      />
      <button type="button" onClick={() => s.generateProgression(evolve.style, length || undefined)}>
        <Icon name="dice" /> New progression
      </button>
      <button type="button" onClick={() => s.varyProgression(evolve.style)}>
        <Icon name="refresh" /> Vary one chord
      </button>
    </div>
  );
}

/** Let the progression change by itself while playing. */
function EvolveRow() {
  const s = useStore();
  const evolve = s.project.harmonyEvolve ?? DEFAULT_EVOLVE;
  const set = (patch: Partial<NonNullable<typeof s.project.harmonyEvolve>>) => s.change((p) => ({ ...p, harmonyEvolve: { ...evolve, ...patch } }));
  const how = EVOLVE_MODES.find((m) => m.value === evolve.mode)!.label;
  return (
    <More
      id="chords-evolve"
      title="Evolve while playing"
      summary={evolve.enabled ? `${how} · every ${evolve.everyLoops === 1 ? 'loop' : `${evolve.everyLoops} loops`}` : 'Off: the chords stay as they are'}
    >
      <div class="controls">
        <Toggle
          label="Evolve while playing"
          description="Changes the progression by itself at the end of a loop"
          checked={evolve.enabled}
          onChange={(enabled) => set({ enabled })}
        />
        {evolve.enabled && (
          <>
            <Segmented label="How" value={evolve.mode} options={EVOLVE_MODES} onChange={(mode) => set({ mode })} />
            <Segmented
              label="Every (loops)"
              value={evolve.everyLoops}
              options={[1, 2, 4, 8].map((n) => ({ value: n, label: String(n) }))}
              onChange={(everyLoops) => set({ everyLoops })}
            />
          </>
        )}
      </div>
    </More>
  );
}

/** One slow build-up and release for the whole song. */
function SongArcRow() {
  const s = useStore();
  const arc = s.project.arc ?? DEFAULT_ARC;
  const set = (patch: Partial<typeof arc>) => s.change((p) => ({ ...p, arc: { ...arc, ...patch } }));
  const depth = `${Math.round(arc.depth * 100)}%`;
  return (
    <More id="arc" title="Song arc" summary={arcActive(arc) ? `${arc.bars} bars up and down · Depth ${depth}` : 'Off: the song stays level'}>
      <div class="controls">
        <Toggle
          label="Build up and release"
          description="All tracks slowly grow to a peak and come down again"
          checked={arc.enabled}
          onChange={(enabled) => set({ enabled })}
        />
        {arc.enabled && (
          <>
            <Segmented label="Length (bars)" value={arc.bars} options={ARC_BARS.map((n) => ({ value: n as number, label: String(n) }))} onChange={(n) => set({ bars: n })} />
            <GenKnob label="Depth" value={arc.depth} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(d) => set({ depth: d })} />
          </>
        )}
      </div>
      {arc.enabled && (
        <p class="hint">
          When it is quiet, tracks play softer and leave out weak notes, and one melody rests. Towards the peak melodies climb and
          change more. Tracks change in turn.
        </p>
      )}
    </More>
  );
}

export function HarmonyEditor() {
  const s = useStore();
  const p = s.project;
  const scale = new Scale(p.key.root, p.key.mode);
  const playing = useLive((l) => (s.sequencer.playing ? s.sequencer.harmonyAt(l.bar).stepIndex : -1));
  const [picked, setPicked] = useState(0);
  // The progression can get shorter by itself while playing.
  const at = Math.min(picked, p.progression.length - 1);
  const step = p.progression[at]!;
  const symbol = (st: ProgressionStep) => Chord.fromDegree(scale, st.degree, st.size ?? 3).symbol();
  const setProgression = (progression: ProgressionStep[]) => s.change((x) => ({ ...x, progression }));
  const update = (patch: Partial<ProgressionStep>) => setProgression(p.progression.map((st, j) => (j === at ? { ...st, ...patch } : st)));
  const total = p.progression.reduce((sum, st) => sum + st.bars, 0);

  return (
    <div class="page harmony-page">
      <div class="page-head">
        <button type="button" class="ghost" onClick={() => s.go({ name: 'performance' })}>
          <Icon name="back" /> Overview
        </button>
        <h1>Harmony</h1>
      </div>

      <Card class="key-card">
        <Select
          label="Key"
          value={p.key.root}
          options={NOTE_NAMES.map((n, i) => ({ value: i, label: n }))}
          onChange={(root) => s.change((x) => ({ ...x, key: { ...x.key, root } }))}
        />
        <Select
          label="Mode"
          value={p.key.mode}
          options={(Object.keys(MODES) as ModeName[]).map((m) => ({ value: m, label: MODE_LABELS[m] }))}
          onChange={(mode) => s.change((x) => ({ ...x, key: { ...x.key, mode } }))}
        />
        {scale.size < 7 && <p class="hint">Pentatonic scales build chords from five notes, so some chords are unusual.</p>}
      </Card>

      <Card
        title={`Chords · ${bars(total)}`}
        actions={
          <button
            type="button"
            onClick={() => {
              setProgression([...p.progression, { degree: 0, bars: 2, size: 3 }]);
              setPicked(p.progression.length);
            }}
          >
            <Icon name="plus" /> Chord
          </button>
        }
      >
        <div class="chord-tiles" role="group" aria-label="Progression">
          {p.progression.map((st, i) => (
            <button
              type="button"
              key={i}
              class={`chord-tile ${i === playing ? 'now' : ''}`}
              style={{ '--bars': st.bars }}
              aria-pressed={i === at}
              onClick={() => setPicked(i)}
            >
              <b>{symbol(st)}</b>
              <span>{bars(st.bars)}</span>
            </button>
          ))}
        </div>
        <div class="chord-edit" role="group" aria-label={`Chord ${at + 1}: ${symbol(step)}`}>
          <Segmented
            label="Degree"
            value={step.degree}
            options={Array.from({ length: scale.size }, (_, d) => ({ value: d, label: Chord.fromDegree(scale, d, 3).roman() }))}
            onChange={(degree) => update({ degree })}
          />
          <Segmented
            label="Type"
            value={step.size ?? 3}
            options={[
              { value: 3 as ChordSize, label: 'Triad' },
              { value: 4 as ChordSize, label: '7th' },
              { value: 5 as ChordSize, label: '9th' },
            ]}
            onChange={(size) => update({ size })}
          />
          <div class="field">
            <span class="field-label">Bars</span>
            <Stepper label="Bars" value={step.bars} min={1} max={16} onChange={(n) => update({ bars: n })} />
          </div>
          <button
            type="button"
            class="square"
            aria-label={`Remove ${symbol(step)}`}
            title="Remove this chord"
            disabled={p.progression.length <= 1}
            onClick={() => {
              setProgression(p.progression.filter((_, j) => j !== at));
              setPicked(Math.max(0, at - 1));
            }}
          >
            <Icon name="trash" />
          </button>
        </div>
        <Generate />
      </Card>

      <div class="more" aria-label="More settings">
        <span class="eyebrow">More settings</span>
        <EvolveRow />
        <SongArcRow />
        <More id="progressions" title="Common progressions" summary={PRESETS.map((x) => x.name).join(', ')}>
          <div class="chips">
            {PRESETS.map((preset) => (
              <button type="button" class="chip" onClick={() => setProgression(preset.degrees.map((degree) => ({ degree, bars: 2, size: 3 })))}>
                {preset.name}
              </button>
            ))}
          </div>
        </More>
      </div>
    </div>
  );
}

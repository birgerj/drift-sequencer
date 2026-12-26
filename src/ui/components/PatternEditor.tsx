import { useMemo, useState } from 'preact/hooks';
import { useNarrow } from '../useNarrow';
import type { DrumParams } from '../../core/generators/drumGenerator';
import type { MotifParams } from '../../core/generators/motifGenerator';
import type { AcidParams } from '../../core/generators/acidGenerator';
import {
  setAcidNote,
  toggleAcidFlag,
  type AcidFlag,
  cycleCondition,
  cycleDrumCell,
  cycleRatchet,
  drumAt,
  drumCell,
  noteStartAt,
  motifNoteAt,
  motifNoteCovering,
  toggleMotifNote,
} from '../../core/pattern/edit';
import { conditionLabel, type Pattern, type PatternEvent } from '../../core/pattern/pattern';
import { fold } from '../../core/pattern/resolve';
import { shiftRegister } from '../../core/engine/trackRuntime';
import { noteName } from '../../core/theory/note';
import type { TrackState } from '../../state/project';
import { useLive, useStore } from '../store';
import { drumIcon, Icon, Segmented } from './controls';
import { tr8sKey, TR8S_GROUP_COLORS } from '../../core/generators/drumPresets';

/** TR-8S lanes take the colour of their group on the panel. */
function laneStyle(note: number): Record<string, string> | undefined {
  const key = tr8sKey(note);
  return key ? { '--accent': TR8S_GROUP_COLORS[key] } : undefined;
}

/** Tap-to-edit grid: drum steps for drum tracks, notes for motif tracks. */
export function PatternEditor({ track }: { track: TrackState }) {
  const s = useStore();
  const rt = s.sequencer.track(track.id);
  const playStep = useLive((l) => {
    const rt = s.sequencer.track(track.id);
    return s.sequencer.playing && l.step >= 0 && rt ? rt.patternStepAt(l.step) : -1;
  });
  if (!rt) return null;
  const pattern = s.editablePattern(track.id) ?? rt.pattern;

  const [mode, setMode] = useState<EditMode>('notes');
  const [noteLength, setNoteLength] = useState(1);

  return (
    <div class="pattern-editor" style={{ '--accent': track.color }}>
      {track.generator.type !== 'acid' && (
        <div class="editor-tools">
          <Segmented
            label="Tap edits"
            value={mode}
            options={[
              { value: 'notes', label: track.generator.type === 'drums' ? 'Steps' : 'Notes' },
              { value: 'condition', label: 'Condition' },
              { value: 'ratchet', label: 'Ratchet' },
            ]}
            onChange={setMode}
          />
          {track.generator.type === 'motif' && mode === 'notes' && (
            <Segmented
              label="New note"
              value={noteLength}
              options={[
                { value: 1, label: '1/16' },
                { value: 2, label: '1/8' },
                { value: 4, label: '1/4' },
                { value: 8, label: '1/2' },
              ]}
              onChange={setNoteLength}
            />
          )}
        </div>
      )}
      {track.generator.type === 'acid' ? (
        <AcidGrid track={track} pattern={pattern} playStep={playStep} />
      ) : track.generator.type === 'drums' ? (
        <DrumGrid track={track} pattern={pattern} playStep={playStep} mode={mode} />
      ) : (
        <MotifGrid track={track} pattern={pattern} playStep={playStep} mode={mode} noteLength={noteLength} />
      )}
      {mode !== 'notes' && <p class="hint">
        {mode === 'condition' &&
          'Tap a hit to cycle its condition: 1:2 plays on the 1st of every 2 passes, 3:4 on the 3rd of every 4, and so on.'}
        {mode === 'ratchet' && 'Tap a hit to repeat it 2, 3 or 4 times within its step.'}
      </p>}
    </div>
  );
}

function StepHeader({ length, playStep, from = 0 }: { length: number; playStep: number; from?: number }) {
  return (
    <>
      <span />
      {Array.from({ length }, (_, k) => {
        const i = from + k;
        return <span class={`step-num ${i % 4 === 0 ? 'beat' : ''} ${i === playStep ? 'now' : ''}`}>{i % 4 === 0 ? i / 4 + 1 : '·'}</span>;
      })}
    </>
  );
}

type EditMode = 'notes' | 'condition' | 'ratchet';

/**
 * The moving column highlight. Drawn as one overlay element so the grid of
 * buttons doesn't re-render on every step.
 */
function Playhead({ step, rows }: { step: number; rows: number }) {
  if (step < 0) return null;
  return <div class="grid-playhead" aria-hidden="true" style={{ gridColumn: `${step + 2} / span 1`, gridRow: `1 / span ${rows}` }} />;
}

/** Short text shown inside a cell for its condition / ratchet. */
function cellBadge(e: PatternEvent | undefined): string {
  if (!e) return '';
  const parts: string[] = [];
  if (e.condition) parts.push(conditionLabel(e.condition));
  if ((e.ratchet ?? 1) > 1) parts.push(`×${e.ratchet}`);
  return parts.join(' ');
}

function DrumGrid({ track, pattern, playStep, mode }: { track: TrackState; pattern: Pattern; playStep: number; mode: EditMode }) {
  const s = useStore();
  const params = track.generator.params as DrumParams;
  const len = pattern.lengthSteps;
  // Phones: one bar per screen with a bar switcher instead of a sideways-scrolling grid.
  const narrow = useNarrow();
  const perBar = Math.max(1, s.project.stepsPerBar);
  const pages = narrow ? Math.max(1, Math.ceil(len / perBar)) : 1;
  const [chosen, setChosen] = useState(0);
  // While playing, the grid follows the playhead until you pick a bar yourself.
  const [follow, setFollow] = useState(true);
  const playPage = playStep >= 0 ? Math.floor(playStep / perBar) : -1;
  const page = Math.min(pages - 1, follow && playPage >= 0 ? playPage : chosen);
  const from = narrow ? page * perBar : 0;
  const count = narrow ? Math.min(perBar, len - from) : len;
  const pick = (p: number) => {
    setChosen(Math.max(0, Math.min(pages - 1, p)));
    setFollow(false);
  };
  const visiblePlay = playStep >= from && playStep < from + count ? playStep - from : -1;
  return (
    <>
      {pages > 1 && (
        <div class="bar-pager" role="group" aria-label="Bar">
          <button type="button" class="square" aria-label="Previous bar" disabled={page === 0} onClick={() => pick(page - 1)}>
            <Icon name="back" size={16} />
          </button>
          <span class="mono bar-pager-pos">
            Bar {page + 1}/{pages}
          </span>
          <button type="button" class="square" aria-label="Next bar" disabled={page === pages - 1} onClick={() => pick(page + 1)}>
            <Icon name="forward" size={16} />
          </button>
          <div class="spacer" />
          <button type="button" class="bar-follow" aria-pressed={follow} onClick={() => setFollow(!follow)} title="Follow the playhead">
            Follow
          </button>
        </div>
      )}
      <div class={narrow ? 'grid-paged' : 'grid-scroll'}>
        <div
          class={`step-grid drums ${params.voices.length > 7 ? 'dense' : ''} ${narrow ? 'paged' : ''}`}
          style={{ gridTemplateColumns: narrow ? `44px repeat(${count}, minmax(0, 1fr))` : `76px repeat(${len}, minmax(38px, 1fr))` }}
        >
          <StepHeader length={count} playStep={playStep} from={from} />
          {useMemo(() => params.voices.map((v) => (
            <>
              <button
                type="button"
                class={`row-label mono drum-label ${v.muted ? 'lane-muted' : ''}`}
                style={laneStyle(v.note)}
                aria-pressed={!!v.muted}
                aria-label={`${v.muted ? 'Unmute' : 'Mute'} ${v.name}`}
                title={v.muted ? 'Muted — tap to unmute' : 'Tap to mute'}
                onClick={() => s.toggleDrumVoiceMute(track.id, v.note)}
              >
                <Icon name={v.muted ? 'mute' : drumIcon(v.name, v.note)} size={18} />
                <span class="drum-name">{v.name}</span>
              </button>
              {Array.from({ length: count }, (_, k) => {
                const step = from + k;
                const state = drumCell(pattern, step, v.note);
                const ev = pattern.events.find(drumAt(step, v.note));
                const badge = cellBadge(ev);
                const onTap = () => {
                  if (mode === 'notes') s.editPattern(track.id, (p) => cycleDrumCell(p, step, v.note, v.velocity));
                  else if (state !== 'off')
                    s.editPattern(track.id, (p) => (mode === 'condition' ? cycleCondition : cycleRatchet)(p, drumAt(step, v.note)));
                };
                return (
                  <button
                    type="button"
                    style={laneStyle(v.note)}
                    class={`cell ${v.muted ? 'lane-muted' : ''} ${state} ${step % 4 === 0 ? 'beat' : ''} ${ev && ev.velocity < 75 ? 'soft' : ev && ev.velocity >= 115 ? 'loud' : ''}`}
                    aria-label={`${v.name} step ${step + 1}: ${state}${badge ? ' ' + badge : ''}`}
                    aria-pressed={state !== 'off'}
                    onClick={onTap}
                  >
                    {badge && <span class="cell-badge">{badge}</span>}
                  </button>
                );
              })}
            </>
          )), [pattern, params.voices, mode, len, from, count, track.id])}
          <Playhead step={visiblePlay} rows={params.voices.length + 1} />
        </div>
      </div>
      {mode === 'notes' && <p class="hint">Tap a step: hit → 50% chance → off.</p>}
    </>
  );
}

function MotifGrid({ track, pattern, playStep, mode, noteLength }: { track: TrackState; pattern: Pattern; playStep: number; mode: EditMode; noteLength: number }) {
  const s = useStore();
  const params = track.generator.params as MotifParams;
  const len = pattern.lengthSteps;
  const bar = useLive((l) => (s.sequencer.playing ? l.bar : 0));
  const moment = s.sequencer.harmonyAt(bar);
  const range = Math.max(4, Math.min(14, params.rangeDegrees));
  const degrees = Array.from({ length: range * 2 + 1 }, (_, i) => range - i);
  const reg = shiftRegister(track.register, track.octave ?? 0);
  const label = (d: number) =>
    noteName(fold(moment.scale.degreeToMidi(moment.chord.degree + d, reg.baseOctave), reg));

  const tap = (step: number, degree: number) => {
    const covering = motifNoteCovering(pattern, step);
    if (mode !== 'notes') {
      if (covering?.pitch.kind === 'degree' && covering.pitch.degree === degree) {
        const start = covering.step;
        s.editPattern(track.id, (p) => (mode === 'condition' ? cycleCondition : cycleRatchet)(p, noteStartAt(start)));
      }
      return;
    }
    // Tapping the tail of a held note shortens it to end here.
    if (covering && covering.step !== step && covering.pitch.kind === 'degree' && covering.pitch.degree === degree) {
      s.editPattern(track.id, (p) => ({
        ...p,
        events: p.events.map((e) => (e === covering ? { ...e, length: step - e.step } : e)),
      }));
      return;
    }
    s.editPattern(track.id, (p) => {
      const added = toggleMotifNote(p, step, degree, params.velocity);
      const note = motifNoteAt(added, step);
      if (!note || motifNoteAt(p, step)) return added;
      // New note: apply the chosen length (up to the next note).
      const next = added.events.find((e) => e.step > step && e.pitch.kind === 'degree');
      const max = (next?.step ?? len) - step;
      return { ...added, events: added.events.map((e) => (e === note ? { ...e, length: Math.min(noteLength, max) } : e)) };
    });
  };

  return (
    <>
      <div class="grid-scroll">
        <div class="step-grid motif" style={{ gridTemplateColumns: `52px repeat(${len}, minmax(34px, 1fr))` }}>
          <StepHeader length={len} playStep={playStep} />
          {useMemo(() => degrees.map((d) => {
            const chordTone = [0, 2, 4].includes(((d % 7) + 7) % 7);
            return (
              <>
                <span class={`row-label mono ${chordTone ? 'chord-tone' : ''}`}>{label(d)}</span>
                {Array.from({ length: len }, (_, step) => {
                  const cover = motifNoteCovering(pattern, step);
                  const on = cover?.pitch.kind === 'degree' && cover.pitch.degree === d;
                  const start = on && cover?.step === step;
                  const badge = start ? cellBadge(cover) : '';
                  return (
                    <button
                      type="button"
                      class={`cell ${start ? 'hit' : on ? 'held' : 'off'} ${chordTone ? 'tone-row' : ''} ${step % 4 === 0 ? 'beat' : ''}`}
                      aria-label={`${label(d)} step ${step + 1}${start ? ': note' : on ? ': held' : ''}${badge ? ' ' + badge : ''}`}
                      aria-pressed={on}
                      onClick={() => tap(step, d)}
                    >
                      {badge && <span class="cell-badge">{badge}</span>}
                    </button>
                  );
                })}
              </>
            );
          }), [pattern, mode, noteLength, len, range, moment.chord.degree, moment.scale, track.id])}
          <Playhead step={playStep} rows={degrees.length + 1} />
        </div>
      </div>
      <p class="hint">
        Rows are scale degrees from the current chord, so your melody follows the progression. Highlighted rows are chord
        tones. Tap to add or remove a note; tap the tail of a note to shorten it.
      </p>
    </>
  );
}

const ACID_FLAGS: { flag: AcidFlag; label: string }[] = [
  { flag: 'up', label: 'Oct ▲' },
  { flag: 'down', label: 'Oct ▼' },
  { flag: 'accent', label: 'Accent' },
  { flag: 'slide', label: 'Slide' },
];

/**
 * 303-style editor: one note (or rest) per step, chosen from scale degrees
 * of the current chord, plus Octave up/down, Accent and Slide per step.
 */
function AcidGrid({ track, pattern, playStep }: { track: TrackState; pattern: Pattern; playStep: number }) {
  const s = useStore();
  const params = track.generator.params as AcidParams;
  const len = pattern.lengthSteps;
  const bar = useLive((l) => (s.sequencer.playing ? l.bar : 0));
  const moment = s.sequencer.harmonyAt(bar);
  const degrees = [7, 6, 5, 4, 3, 2, 1, 0];
  const label = (d: number) => {
    const n = moment.scale.degreeToMidi(moment.chord.degree + d, track.register.baseOctave);
    return noteName(n).replace(/-?\d+$/, '') + (d === 7 ? '′' : '');
  };

  const cells = useMemo(() => {
    const at = new Map(pattern.events.filter((e) => e.pitch.kind === 'degree').map((e) => [e.step, e]));
    const noteRows = degrees.map((d) => {
      const chordTone = [0, 2, 4, 7].includes(d);
      return (
        <>
          <span class={`row-label mono ${chordTone ? 'chord-tone' : ''}`}>{label(d)}</span>
          {Array.from({ length: len }, (_, step) => {
            const ev = at.get(step);
            const on = ev?.pitch.kind === 'degree' && ev.pitch.degree === d;
            return (
              <button
                type="button"
                class={`cell ${on ? 'hit' : 'off'} ${chordTone ? 'tone-row' : ''} ${step % 4 === 0 ? 'beat' : ''} ${on && ev?.accent ? 'accented' : ''}`}
                aria-label={`${label(d)} step ${step + 1}${on ? ': note' : ''}`}
                aria-pressed={on}
                onClick={() => s.editPattern(track.id, (p) => setAcidNote(p, step, d, { gate: params.gate, velocity: params.velocity }))}
              />
            );
          })}
        </>
      );
    });
    const flagRows = ACID_FLAGS.map(({ flag, label: name }) => (
      <>
        <span class="row-label mono flag-label">{name}</span>
        {Array.from({ length: len }, (_, step) => {
          const ev = at.get(step);
          const octave = ev?.pitch.kind === 'degree' ? (ev.pitch.octave ?? 0) : 0;
          const on = !!ev && (flag === 'accent' ? !!ev.accent : flag === 'slide' ? !!ev.slide : flag === 'up' ? octave === 1 : octave === -1);
          const disabled = !ev || (flag === 'slide' && !at.has(step - 1) && step !== 0);
          return (
            <button
              type="button"
              class={`cell flag ${on ? 'hit' : 'off'} ${step % 4 === 0 ? 'beat' : ''}`}
              aria-label={`${name} step ${step + 1}${on ? ': on' : ''}`}
              aria-pressed={on}
              disabled={disabled}
              onClick={() => s.editPattern(track.id, (p) => toggleAcidFlag(p, step, flag))}
            />
          );
        })}
      </>
    ));
    return [...noteRows, <div class="flag-sep" style={{ gridColumn: `1 / span ${len + 1}` }} />, ...flagRows];
  }, [pattern, len, moment.chord.degree, moment.scale, params.gate, params.velocity, track.id]);

  return (
    <>
      <div class="grid-scroll">
        <div class="step-grid acid" style={{ gridTemplateColumns: `56px repeat(${len}, minmax(34px, 1fr))` }}>
          <StepHeader length={len} playStep={playStep} />
          {cells}
          <Playhead step={playStep} rows={degrees.length + ACID_FLAGS.length + 2} />
        </div>
      </div>
      <p class="hint">
        Tap a note to place it, tap it again for a rest. Below: octave up/down, accent and slide per step. A slide glides from
        the previous note, so it needs a note right before it.
      </p>
    </>
  );
}

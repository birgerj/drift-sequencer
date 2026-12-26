import { useRef } from 'preact/hooks';
import { arcActive, arcPhase, tensionAt, type SongArc } from '../../core/engine/arc';
import { phraseActive } from '../../core/engine/phrasing';
import { Chord } from '../../core/theory/chord';
import type { TrackState } from '../../state/project';
import { latestChange } from '../changes';
import { Icon } from '../components/controls';
import { PatternView } from '../components/PatternView';
import { useLive, useStore } from '../store';

/** Overview: the chords, what changed last, and one low row per track. */
export function Performance() {
  const s = useStore();
  const p = s.project;
  return (
    <div class="performance">
      <Progression />
      <div class="perf-status">
        <LatestChange />
        {arcActive(p.arc) && <ArcPosition arc={p.arc} />}
      </div>
      <ul class="lanes" aria-label="Tracks">
        {p.tracks.map((t) => (
          <Lane key={t.id} track={t} />
        ))}
      </ul>
      {/* On phones the track strip is hidden here, and its Add button with it. */}
      <button type="button" class="phone-only add-track" onClick={() => s.addTrack()}>
        <Icon name="plus" size={16} /> Add track
      </button>
    </div>
  );
}

/** The whole progression is one button to Harmony; chords are as wide as they last. */
function Progression() {
  const s = useStore();
  const p = s.project;
  const scale = s.sequencer.currentHarmony.scale;
  const step = useLive((l) => (s.sequencer.playing ? l.step : -1));
  const now = step >= 0 ? s.sequencer.harmonyAt(Math.floor(step / p.stepsPerBar)) : undefined;
  const chords = p.progression.map((c) => ({ bars: c.bars, chord: Chord.fromDegree(scale, c.degree, c.size ?? 3) }));
  return (
    <button
      type="button"
      class="chords"
      onClick={() => s.go({ name: 'harmony' })}
      aria-label={`Progression ${chords.map((c) => c.chord.symbol()).join(', ')}. Edit progression`}
    >
      {chords.map(({ bars, chord }, i) => {
        const active = i === now?.stepIndex;
        const done = active ? (now.barInChord + ((step % p.stepsPerBar) + 1) / p.stepsPerBar) / bars : 0;
        return (
          <span class={`chord ${active ? 'active' : ''}`} style={{ flexGrow: bars }} title={`${bars} bar${bars === 1 ? '' : 's'}`}>
            <b>{chord.symbol()}</b>
            <span class="mono">{chord.roman()}</span>
            {active && <i style={{ transform: `scaleX(${Math.min(1, done)})` }} />}
          </span>
        );
      })}
    </button>
  );
}

function LatestChange() {
  const s = useStore();
  const change = latestChange(s.log);
  if (!change) return <span class="last-change">Changes appear here while playing</span>;
  const { entry, more } = change;
  return (
    <span class="last-change">
      <span class="swatch small" style={{ background: entry.color }} />
      <span class="mono">Bar {entry.bar + 1}</span>
      <span class="last-change-text">
        {entry.text}
        {more > 0 && ` · ${more} more`}
      </span>
    </span>
  );
}

const ARC_W = 120;
const ARC_POINTS = 60;
const arcY = (arc: SongArc, x: number) => 21 - 20 * tensionAt(arc, x * arc.bars * 0.9999);

function arcPath(arc: SongArc, to: number): string {
  const points = Array.from({ length: Math.floor(to * ARC_POINTS) + 1 }, (_, i) => i / ARC_POINTS);
  return 'M' + [...points, to].map((x) => `${(x * ARC_W).toFixed(1)} ${arcY(arc, x).toFixed(1)}`).join('L');
}

/** Where the song is in its slow build-up and release. */
function ArcPosition({ arc }: { arc: SongArc }) {
  const s = useStore();
  const bar = useLive((l) => (s.sequencer.playing && l.step >= 0 ? l.bar : -1));
  const playing = bar >= 0;
  const at = playing ? bar % arc.bars : 0;
  const x = at / arc.bars;
  const word = playing ? arcPhase(arc, bar) : 'Song arc';
  return (
    <span
      class="arc"
      role="img"
      aria-label={playing ? `Song arc: ${word.toLowerCase()}, bar ${at + 1} of ${arc.bars}` : `Song arc of ${arc.bars} bars`}
      title={`Song arc: one slow build-up and release over ${arc.bars} bars`}
    >
      <span class="arc-word">{word}</span>
      <svg viewBox={`0 0 ${ARC_W} 22`} preserveAspectRatio="none" aria-hidden="true">
        <path d={arcPath(arc, 1)} stroke="var(--line-2)" stroke-width="2" />
        {playing && <path d={arcPath(arc, x)} stroke="var(--muted)" stroke-width="2" />}
        {playing && <path d={`M${(x * ARC_W).toFixed(1)} ${arcY(arc, x).toFixed(1)}h.01`} stroke="var(--text)" stroke-width="8" stroke-linecap="round" />}
      </svg>
      <span class="mono">{playing ? `${at + 1}/${arc.bars}` : `${arc.bars} bars`}</span>
    </span>
  );
}

function Lane({ track }: { track: TrackState }) {
  const s = useStore();
  const rt = s.sequencer.track(track.id);
  const out = s.trackOutput(track);
  const offline = !s.portAvailable(out.portName);
  const silent = track.muted || (s.project.tracks.some((t) => t.solo) && !track.solo);
  const resting = useLive(
    (l) =>
      s.sequencer.playing &&
      l.step >= 0 &&
      ((!!track.phrase && !phraseActive(track.phrase, l.bar)) || s.sequencer.restsInArc(track.id, l.bar)),
  );
  // The outline lights up when this track changes, not when the page opens.
  const changed = s.log.find((e) => e.trackId === track.id)?.id ?? 0;
  const seen = useRef(changed);
  const state = offline
    ? { icon: 'unplug', text: `Offline: ${s.device(track.deviceId)?.name ?? out.portName}`, cls: 'warn' }
    : resting
      ? { icon: 'pause', text: 'Resting', cls: '' }
      : track.frozen
        ? { icon: 'snow', text: 'Frozen', cls: '' }
        : undefined;
  return (
    <li class={`lane ${silent ? 'silent' : ''} ${resting ? 'resting' : ''} ${offline ? 'offline' : ''}`} style={{ '--accent': track.color }}>
      <button
        type="button"
        class="lane-open"
        aria-label={`Open ${track.name}${state ? `. ${state.text}` : ''}`}
        onClick={() => s.go({ name: 'track', trackId: track.id })}
      >
        <span class="lane-who">
          <span class="lane-name">
            <span class="swatch" />
            <span class="lane-title">{track.name}</span>
            <Icon name="forward" size={16} />
          </span>
          {state && (
            <span class={`lane-state ${state.cls}`}>
              <Icon name={state.icon} size={14} />
              <span>{state.text}</span>
            </span>
          )}
        </span>
        <span class="lane-pattern">
          {rt && <PatternView track={track} pattern={rt.pattern} harmony={s.sequencer.currentHarmony} overview />}
          {changed !== seen.current && <span key={changed} class="lane-flash" />}
        </span>
      </button>
      <div class="lane-buttons">
        <button type="button" class="square" aria-pressed={track.muted} aria-label={`Mute ${track.name}`} onClick={() => s.updateTrack(track.id, { muted: !track.muted })}>
          <Icon name={track.muted ? 'mute' : 'speaker'} />
        </button>
        <button type="button" class="square" aria-pressed={track.solo} aria-label={`Solo ${track.name}`} onClick={() => s.updateTrack(track.id, { solo: !track.solo })}>
          <Icon name="solo" />
        </button>
        <button type="button" class="square lane-dice" aria-label={`New pattern for ${track.name}`} onClick={() => s.regenerate(track.id)}>
          <Icon name="dice" />
        </button>
      </div>
    </li>
  );
}

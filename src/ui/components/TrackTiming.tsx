import { TRACK_RATES } from '../../core/engine/trackRuntime';
import type { TrackState } from '../../state/project';
import { useStore } from '../store';
import { Segmented } from './controls';
import { OctaveControl } from './OctaveControl';

export const LENGTH_OPTIONS = [8, 16, 32, 64, 128].map((n) => ({ value: n, label: String(n) }));

export const RATE_LABELS: Record<number, string> = { 2: '×2', 1: '×1', 0.5: '½', 0.25: '¼' };

/** How long one pass of a pattern takes: "4 bars", "2 beats". */
export function passLabel(lengthSteps: number, stepsPerBar: number, rate = 1): string {
  const bars = lengthSteps / stepsPerBar / rate;
  const [n, unit] = bars >= 1 ? [bars, 'bar'] : [bars * 4, 'beat'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/** The settings of TrackTiming in one line. */
export function timingSummary(track: TrackState, lengthSteps: number): string {
  const octave = track.octave ?? 0;
  return [
    `${lengthSteps} steps`,
    RATE_LABELS[track.rate ?? 1] ?? `×${track.rate}`,
    ...(track.generator.type === 'drums' ? [] : [`Octave ${octave > 0 ? '+' : ''}${octave}`]),
  ].join(' · ');
}

/** Pattern length in steps, playback speed and octave for one track. */
export function TrackTiming({ track, lengthSteps }: { track: TrackState; lengthSteps: number }) {
  const s = useStore();
  return (
    <div class="timing-row">
      <Segmented label="Length (steps)" value={lengthSteps} options={LENGTH_OPTIONS} onChange={(n) => s.setTrackLength(track.id, n)} />
      <Segmented
        label="Speed"
        value={track.rate ?? 1}
        options={TRACK_RATES.map((r) => ({ value: r, label: RATE_LABELS[r]! }))}
        onChange={(r) => s.updateTrack(track.id, { rate: r })}
      />
      {track.generator.type !== 'drums' && (
        <div class="field">
          <span class="field-label">Octave</span>
          <OctaveControl track={track} compact />
        </div>
      )}
    </div>
  );
}

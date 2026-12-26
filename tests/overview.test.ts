import { describe, expect, it } from 'vitest';
import { arcPhase, restingTrack } from '../src/core/engine/arc';
import { Sequencer } from '../src/core/engine/sequencer';
import { createProject } from '../src/state/templates';
import { latestChange } from '../src/ui/changes';

const entry = (id: number, bar: number, text: string) => ({ id, bar, text, color: '#fff' });

describe('overview', () => {
  it('shows the newest change and counts the others on the same bar once', () => {
    expect(latestChange([])).toBeUndefined();
    const log = [entry(5, 8, 'Keys develops the theme'), entry(4, 8, 'Bass varies its pattern'), entry(3, 8, 'Bass varies its pattern'), entry(2, 4, 'Pad varies its pattern')];
    expect(latestChange(log)).toEqual({ entry: log[0], more: 1 });
  });

  it('names the parts of the song arc', () => {
    const arc = { enabled: true, bars: 64, depth: 0.5 };
    expect([0, 30, 45, 60, 64].map((b) => arcPhase(arc, b))).toEqual(['Building up', 'Building up', 'Peak', 'Winding down', 'Building up']);
  });

  it('knows which track rests at the end of the arc', () => {
    const base = createProject('techno');
    const motif = base.tracks.find((t) => t.generator.type === 'motif' || t.generator.type === 'arp') ?? base.tracks[0]!;
    const mel = (id: string) => ({ ...motif, id, muted: false, solo: false, phrase: undefined, generator: { ...motif.generator } });
    const arc = { enabled: true, bars: 64, depth: 0.5 };
    const seq = new Sequencer({ ...base, arc, tracks: [mel('a'), mel('b')] }, { get: () => undefined } as never);
    expect(restingTrack(arc, 62, 2)).toBe(0);
    expect([seq.restsInArc('a', 62), seq.restsInArc('b', 62), seq.restsInArc('a', 126), seq.restsInArc('b', 126), seq.restsInArc('a', 10)]).toEqual([true, false, false, true, false]);
    seq.update({ ...seq.state, arc: { ...arc, enabled: false } });
    expect(seq.restsInArc('a', 62)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { mainControls, moreControls, PARAM_SCHEMA, TRACK_TYPES } from '../src/ui/paramSchema';

describe('Evolve tab', () => {
  it('shows every setting of every track type exactly once', () => {
    for (const { type } of TRACK_TYPES) {
      const params = { style: 'pulse' }; // also shows the settings that depend on another one
      const shown = [...mainControls(type, params), ...moreControls(type, params, ['notes']), ...moreControls(type, params, ['rhythm', 'dynamics'])].map((c) => c.key);
      const all = PARAM_SCHEMA[type].map((c) => c.key).filter((k) => k !== 'mutation');
      expect(shown.sort(), type).toEqual(all.sort());
      expect(mainControls(type, params).length, type).toBeGreaterThan(0);
    }
  });
});

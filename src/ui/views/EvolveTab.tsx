import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { arcActive } from '../../core/engine/arc';
import type { DrumParams, DrumVoice } from '../../core/generators/drumGenerator';
import type { InstrumentDefinition } from '../../core/instruments/instrument';
import { DEFAULT_INTERPLAY, interplayActive, type InterplaySettings } from '../../core/engine/interplay';
import { noteName } from '../../core/theory/note';
import { tr8sKey, TR8S_GROUP_COLORS, TR8S_VOICE_ORDER } from '../../core/generators/drumPresets';
import type { TrackState } from '../../state/project';
import { Card, Icon, Segmented, Select, Toggle, TYPE_ICONS, drumIcon } from '../components/controls';
import { BarField, DegreeLadder, EuclidLane, EuclidRing, GateControl, GenKnob, PulseDots, StepButtons, VelocityBar } from '../components/GenControls';
import { PatternView } from '../components/PatternView';
import { controlGroup, controlWidget, mainControls, moreControls, PARAM_SCHEMA, TRACK_TYPES, type Control } from '../paramSchema';
import { useStore } from '../store';

function describe(track: TrackState, controls: Control[]): string {
  const params = track.generator.params as unknown as Record<string, unknown>;
  return controls
    .map((c) => {
      const v = params[c.key];
      if (c.kind === 'toggle') return `${c.label} ${v ? 'on' : 'off'}`;
      if (c.kind === 'choice') return `${c.label} ${c.options.find((o) => o.value === v)?.label ?? ''}`;
      return `${c.label} ${c.format(Number(v ?? c.min))}`;
    })
    .join(' · ');
}

/** Evolve: what the track plays, how it changes, and more settings behind closed rows. */
export function EvolveTab({ track, instrument, together }: { track: TrackState; instrument: InstrumentDefinition | undefined; together: ComponentChildren }) {
  const s = useStore();
  const type = track.generator.type;
  const params = track.generator.params as unknown as Record<string, unknown>;
  const drums = type === 'drums';
  const written = track.userPattern ? 'written' : '';
  const current = TRACK_TYPES.find((t) => t.type === type);
  const notes = moreControls(type, params, ['notes']);
  const rhythm = moreControls(type, params, ['rhythm', 'dynamics']);
  const h = track.humanize ?? { timing: 0, velocity: 0, layBack: 0 };
  const feelOn = [h.timing > 0 && `Timing ±${Math.round(h.timing * 18)} ms`, h.velocity > 0 && `Velocity ${Math.round(h.velocity * 100)}%`, h.layBack > 0 && `Lay back ${Math.round(h.layBack * 25)} ms`].filter(Boolean);
  const names = (track.interplay?.listenTo ?? []).map((id) => s.project.tracks.find((t) => t.id === id)?.name).filter(Boolean);
  const others = [
    names.length > 0 && `Listens to ${names.join(', ')}`,
    track.phrase && (track.phrase.role === 'call' ? 'Call' : 'Response'),
  ].filter(Boolean);
  return (
    <div class="detail-section span-all generator-tab evolve-tab">
      <div class="gen-type-row">
        <div class="type-chips" role="radiogroup" aria-label="Track type">
          {TRACK_TYPES.map((t) => (
            <button type="button" role="radio" class="type-chip" aria-checked={type === t.type} title={t.description} onClick={() => s.setTrackType(track.id, t.type)}>
              <Icon name={TYPE_ICONS[t.type] ?? 'motif'} size={16} />
              {t.label}
            </button>
          ))}
        </div>
        <span class="hint gen-type-desc">{current?.description}</span>
      </div>

      <Preview track={track} />

      {track.userPattern && (
        <div class="gen-written" role="status">
          <Icon name="snow" size={18} />
          <p>
            <b>Plays a written pattern.</b> The dimmed settings mostly shape generated patterns.
          </p>
          <button type="button" onClick={() => s.regenerate(track.id)}>
            <Icon name="dice" /> Use generated pattern
          </button>
        </div>
      )}

      <div class={`evolve-cards ${written}`}>
        <Module title="What it plays" class="plays">
          <Controls track={track} controls={mainControls(type, params)} />
          {type === 'chords' && (
            <p class="hint">
              The chords come from the progression.{' '}
              <button type="button" class="link" onClick={() => s.go({ name: 'harmony' })}>
                Edit the progression
              </button>
            </p>
          )}
        </Module>
        <ChangeCard track={track} />
      </div>

      <div class={`more ${written}`} aria-label="More settings">
        <span class="eyebrow">More settings</span>
        {drums && (
          <More id="voices" title="Voices" summary={`${(track.generator.params as DrumParams).voices.length} voices · hits, rotate, chance and velocity`}>
            <DrumVoices track={track} instrument={instrument} />
          </More>
        )}
        {notes.length > 0 && (
          <More id="notes" title="Notes" summary={describe(track, notes)}>
            <Controls track={track} controls={notes} />
          </More>
        )}
        {rhythm.length > 0 && (
          <More id="rhythm" title={rhythm.some((c) => controlGroup(c) !== 'dynamics') ? 'Rhythm and loudness' : 'Loudness'} summary={describe(track, rhythm)}>
            <Controls track={track} controls={rhythm} />
          </More>
        )}
        <More id="feel" title="Human feel" summary={feelOn.join(' · ') || 'Off: plays exactly on the grid'}>
          <FeelCard track={track} />
        </More>
        <More id="others" title="Other tracks" summary={others.join(' · ') || 'Plays on its own'}>
          <div class="more-columns">
            <ListenCard track={track} />
            {together}
          </div>
        </More>
      </div>
    </div>
  );
}

const openRows = new Set<string>();

/** A closed row that says what is set; tap to open. Stays open while switching tracks. */
function More({ id, title, summary, children }: { id: string; title: string; summary: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(openRows.has(id));
  return (
    <section class={`more-row row-${id} ${open ? 'open' : ''}`}>
      <button
        type="button"
        class="more-head"
        aria-expanded={open}
        onClick={() => {
          if (open) openRows.delete(id);
          else openRows.add(id);
          setOpen(!open);
        }}
      >
        <b>{title}</b>
        <span class="more-summary">{open ? '' : summary}</span>
        <Icon name="forward" size={16} />
      </button>
      {open && <div class="more-body">{children}</div>}
    </section>
  );
}

/** Everything about how the track develops over time, in one card. */
function ChangeCard({ track }: { track: TrackState }) {
  const s = useStore();
  const memory = track.memory ?? { every: 0, mode: 'theme' as const };
  const mutation = PARAM_SCHEMA[track.generator.type].filter((c) => c.key === 'mutation');
  const amount = Number((track.generator.params as unknown as Record<string, unknown>).mutation ?? 0);
  const arc = s.project.arc;
  const every = track.mutationIntervalBars;
  const bars = `${every} bar${every === 1 ? '' : 's'}`;
  const text = track.frozen
    ? 'Frozen: the pattern stays as it is.'
    : amount === 0
      ? 'Stays the same. Turn up Amount to let it change.'
      : memory.every === 0
        ? `Changes about every ${bars} and keeps wandering.`
        : `Changes about every ${bars}. After ${memory.every} changes ${memory.mode === 'recall' ? 'an earlier version' : 'the theme'} returns${memory.mode === 'develop' ? ', and slowly moves on too' : ''}.`;
  const arcLink = (
    <p class="hint">
      {arcActive(arc) ? `The song arc also shapes this track: ${arc.bars} bars up and down. ` : 'The song arc is off. '}
      <button type="button" class="link" onClick={() => s.go({ name: 'harmony' })}>
        Song arc
      </button>
    </p>
  );
  if (!mutation.length) {
    return (
      <Module title="How it changes">
        <p class="hint">A drone doesn’t change by itself. Give it movement on the Sound tab.</p>
        {arcLink}
      </Module>
    );
  }
  return (
    <Module title="How it changes">
      <p class="change-text" aria-live="polite">{text}</p>
      <div class="change-row">
        <ParamControl control={{ ...mutation[0]!, label: 'Amount' }} track={track} />
        <div class="change-fields">
          <Segmented
            label="Change every (bars)"
            value={every}
            options={[1, 2, 4, 8, 16].map((b) => ({ value: b, label: String(b) }))}
            onChange={(mutationIntervalBars) => s.updateTrack(track.id, { mutationIntervalBars })}
          />
          <Segmented
            label="Come back after (changes)"
            value={memory.every}
            options={[0, 2, 3, 4, 6].map((n) => ({ value: n, label: n === 0 ? 'Never' : String(n) }))}
            onChange={(n) => s.updateTrack(track.id, { memory: { ...memory, every: n } })}
          />
          {memory.every > 0 && (
            <Segmented
              label="Come back to"
              value={memory.mode}
              options={[
                { value: 'develop', label: 'Growing theme' },
                { value: 'theme', label: 'Same theme' },
                { value: 'recall', label: 'Earlier version' },
              ]}
              onChange={(mode) => s.updateTrack(track.id, { memory: { ...memory, mode } })}
            />
          )}
        </div>
      </div>
      {arcLink}
    </Module>
  );
}

/** What the generator plays right now; redraws as soon as a setting changes it. */
function Preview({ track }: { track: TrackState }) {
  const s = useStore();
  const rt = s.sequencer.track(track.id);
  if (!rt) return null;
  return (
    <button type="button" class="evolve-preview" aria-label="What it plays now. Open the pattern" onClick={() => s.setTrackTab('pattern')}>
      <PatternView track={track} pattern={rt.pattern} harmony={s.sequencer.currentHarmony} height={84} overview />
    </button>
  );
}

function Module(props: { title: string; class?: string; children: ComponentChildren }) {
  return (
    <Card title={props.title} class={`gen-module ${props.class ?? ''}`}>
      {props.children}
    </Card>
  );
}

/** A set of parameters: bars and choices first, then knobs side by side, then switches. */
function Controls({ track, controls }: { track: TrackState; controls: Control[] }) {
  const s = useStore();
  const params = track.generator.params as unknown as Record<string, unknown>;
  const set = (key: string, v: unknown) => s.setTrackParam(track.id, key, v);
  const velocity = controls.find((c) => c.key === 'velocity');
  const variation = controls.find((c) => c.key === 'velocityVariation');
  const rest = controls.filter((c) => c !== velocity && (c !== variation || !velocity));
  const of = (f: (w: string) => boolean) => rest.filter((c) => f(controlWidget(c)));
  const knobs = of((w) => w === 'knob');
  return (
    <div class="controls">
      {knobs.length > 0 && (
        <div class="gen-knobs">
          {knobs.map((c) => (
            <ParamControl control={c} track={track} />
          ))}
        </div>
      )}
      {of((w) => w !== 'knob' && w !== 'toggle').map((c) => (
        <ParamControl control={c} track={track} />
      ))}
      {velocity && (
        <VelocityBar
          velocity={Number(params.velocity ?? 100)}
          variation={variation ? Number(params.velocityVariation ?? 0) : undefined}
          onVelocity={(v) => set('velocity', v)}
          onVariation={variation ? (v) => set('velocityVariation', v) : undefined}
        />
      )}
      {of((w) => w === 'toggle').map((c) => (
        <ParamControl control={c} track={track} />
      ))}
    </div>
  );
}

function ParamControl({ control: c, track }: { control: Control; track: TrackState }) {
  const s = useStore();
  const params = track.generator.params as unknown as Record<string, unknown>;
  const value = params[c.key];
  const set = (v: unknown) => s.setTrackParam(track.id, c.key, v);
  switch (c.kind) {
    case 'toggle':
      return <Toggle label={c.label} description={c.description} checked={Boolean(value)} onChange={set} />;
    case 'choice':
      return <Segmented label={c.label} value={value as string | number} options={c.options} onChange={set} />;
    case 'range': {
      const n = Number(value ?? c.min);
      switch (controlWidget(c)) {
        case 'steps':
          return <StepButtons label={c.label} value={n} min={c.min} max={c.max} format={c.format} onChange={set} />;
        case 'ladder':
          return <DegreeLadder label={c.label} value={n} min={c.min} max={c.max} onChange={set} />;
        case 'pulses':
          return <PulseDots label={c.label} value={n} min={c.min} max={c.max} onChange={set} />;
        case 'gate':
          return <GateControl label={c.label} value={n} min={c.min} max={c.max} step={c.step} onChange={set} />;
        default:
          return <GenKnob label={c.label} value={n} min={c.min} max={c.max} step={c.step} format={c.format} onChange={set} />;
      }
    }
  }
}

/** Humanize and kick awareness. */
function FeelCard({ track }: { track: TrackState }) {
  const s = useStore();
  const h = track.humanize ?? { timing: 0, velocity: 0, layBack: 0 };
  const setH = (patch: Partial<typeof h>) => s.updateTrack(track.id, { humanize: { ...h, ...patch } });
  const bassLike = track.generator.type === 'bass' || track.generator.type === 'acid';
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <Module title="Human feel">
      <div class="gen-knobs">
        <GenKnob label="Timing drift" value={h.timing} min={0} max={1} step={0.01} format={(x) => `±${Math.round(x * 18)} ms`} onChange={(timing) => setH({ timing })} />
        <GenKnob label="Velocity drift" value={h.velocity} min={0} max={1} step={0.01} format={pct} onChange={(velocity) => setH({ velocity })} />
        <GenKnob label="Lay back" value={h.layBack} min={0} max={1} step={0.01} format={(x) => `${Math.round(x * 25)} ms`} onChange={(layBack) => setH({ layBack })} />
      </div>
      {bassLike && (
        <Segmented
          label="Kick drum"
          value={track.kickMode ?? 'off'}
          options={[
            { value: 'off', label: 'Ignore' },
            { value: 'avoid', label: 'Make room' },
            { value: 'duck', label: 'Duck' },
          ]}
          onChange={(kickMode) => s.updateTrack(track.id, { kickMode })}
        />
      )}
      <p class="hint">
        {bassLike && track.kickMode === 'avoid' ? 'Bass notes that land on a kick move to the next step, if it is free. ' : ''}
        {bassLike && track.kickMode === 'duck' ? 'Bass notes on a kick play softer, like sidechain. ' : ''}
        Makes a track sound played rather than programmed.
      </p>
    </Module>
  );
}

/** Interplay: this track reacts to what other tracks play on the same step. */
function ListenCard({ track }: { track: TrackState }) {
  const s = useStore();
  const settings = track.interplay ?? DEFAULT_INTERPLAY;
  const set = (patch: Partial<InterplaySettings>) => s.updateTrack(track.id, { interplay: { ...settings, ...patch } });
  const others = s.project.tracks.filter((t) => t.id !== track.id);
  const drums = track.generator.type === 'drums';
  const names = settings.listenTo.map((id) => others.find((t) => t.id === id)?.name).filter(Boolean).join(' and ');
  const toggle = (id: string) =>
    set({ listenTo: settings.listenTo.includes(id) ? settings.listenTo.filter((x) => x !== id) : [...settings.listenTo, id] });
  const active = interplayActive(track.interplay);
  return (
    <Module title="Listens to">
      <div class="chips" role="group" aria-label="Tracks to listen to">
        {others.map((t) => (
          <button type="button" class="chip" style={{ '--accent': t.color }} aria-pressed={settings.listenTo.includes(t.id)} onClick={() => toggle(t.id)}>
            {t.name}
          </button>
        ))}
        {others.length === 0 && <span class="hint">Add another track first.</span>}
      </div>
      {settings.listenTo.length > 0 && (
        <>
          <Segmented
            label="Rhythm"
            value={settings.rhythm}
            options={[
              { value: 'free', label: 'Own rhythm' },
              { value: 'space', label: 'Make room' },
              { value: 'lock', label: 'Play along' },
            ]}
            onChange={(rhythm) => set({ rhythm })}
          />
          <div class="gen-knobs">
            <GenKnob label="Strength" value={settings.amount} min={0} max={1} step={0.05} format={(x) => `${Math.round(x * 100)}%`} onChange={(amount) => set({ amount })} />
          </div>
          {!drums && (
            <Toggle
              label="Different note"
              description="On the beat, pick a chord tone they aren’t playing"
              checked={settings.otherTone}
              onChange={(otherTone) => set({ otherTone })}
            />
          )}
        </>
      )}
      <p class="hint">
        {!active
          ? 'Pick tracks to listen to. This track then reacts to what they play, live — also after they change.'
          : [
              settings.rhythm === 'space' ? `Rests where ${names} play${settings.listenTo.length > 1 ? '' : 's'}.` : '',
              settings.rhythm === 'lock' ? `Plays together with ${names} and rests in between.` : '',
              settings.otherTone && !drums ? `On the beat it avoids the note ${names} ${settings.listenTo.length > 1 ? 'play' : 'plays'}.` : '',
            ]
              .filter(Boolean)
              .join(' ')}
      </p>
    </Module>
  );
}

/** Drum voices: one compact row each — ring, name and note, the bar it plays, and its settings. */
function DrumVoices({ track, instrument }: { track: TrackState; instrument: InstrumentDefinition | undefined }) {
  const s = useStore();
  const params = track.generator.params as DrumParams;
  const setVoices = (voices: DrumVoice[]) => s.setTrackParam(track.id, 'voices', voices);
  const update = (i: number, patch: Partial<DrumVoice>) => setVoices(params.voices.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const triggers = (instrument?.triggers ?? []).filter((t, i, all) => all.findIndex((x) => x.note === t.note) === i);
  const noteOptions = (current: number) => {
    const opts = triggers.map((t) => ({ value: t.note, label: `${t.name} (${t.note})` }));
    if (!opts.some((o) => o.value === current)) opts.unshift({ value: current, label: `${noteName(current)} (${current})` });
    return opts;
  };
  const step = (label: string, value: number, min: number, max: number, onChange: (v: number) => void) => (
    <div class="voice-step" role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(min, value - 1))}>
        <Icon name="minus" size={16} />
      </button>
      <span class="mono">{value}</span>
      <button type="button" aria-label={`Increase ${label}`} onClick={() => onChange(Math.min(max, value + 1))}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
  return (
    <Card
      title="Voices"
      class="drum-voices"
      actions={
        <>
          {params.voices.length < TR8S_VOICE_ORDER.length && (
            <button type="button" onClick={() => s.addAllTr8sVoices(track.id)}>
              <Icon name="plus" /> All TR-8S lanes
            </button>
          )}
          <button
            type="button"
            onClick={() => setVoices([...params.voices, { name: 'NEW', note: 37, pulses: 3, rotate: 0, probability: 0.7, velocity: 90 }])}
          >
            <Icon name="plus" /> Voice
          </button>
        </>
      }
    >
      <div class="dv-head" aria-hidden="true">
        <span />
        <span>Voice</span>
        <span>Bar · 16 steps</span>
        <span>Hits</span>
        <span>Rotate</span>
        <span>Chance</span>
        <span>Velocity</span>
        <span />
      </div>
      <div class="dv-rows">
        {params.voices.map((v, i) => (
          <div class={`dv-row ${v.muted ? 'muted' : ''}`}>
            <button
              type="button"
              class="dv-ring"
              aria-pressed={Boolean(v.muted)}
              aria-label={`Mute ${v.name}`}
              title={v.muted ? 'Muted — tap to unmute' : 'Tap to mute'}
              style={tr8sKey(v.note) ? { '--accent': TR8S_GROUP_COLORS[tr8sKey(v.note)!] } : undefined}
              onClick={() => s.toggleDrumVoiceMute(track.id, v.note)}
            >
              <EuclidRing pulses={v.pulses} rotate={v.rotate} />
              <span class="dv-icon">
                <Icon name={drumIcon(v.name, v.note)} size={14} />
              </span>
            </button>
            <div class="dv-name">
              <input
                class="voice-name mono"
                aria-label="Voice name"
                value={v.name}
                maxLength={6}
                onChange={(e) => update(i, { name: (e.target as HTMLInputElement).value })}
              />
              <Select hideLabel label={`${v.name} note`} value={v.note} options={noteOptions(v.note)} onChange={(note) => update(i, { note })} />
            </div>
            <EuclidLane pulses={v.pulses} rotate={v.rotate} probability={v.probability} muted={v.muted} />
            {step(`${v.name} hits`, v.pulses, 0, 16, (pulses) => update(i, { pulses }))}
            {step(`${v.name} rotate`, v.rotate, 0, 15, (rotate) => update(i, { rotate }))}
            <BarField
              label={`${v.name} chance`}
              value={v.probability}
              min={0}
              max={1}
              step={0.01}
              format={(x) => `${Math.round(x * 100)}%`}
              onChange={(probability) => update(i, { probability })}
            />
            <BarField label={`${v.name} velocity`} value={v.velocity} min={1} max={127} step={1} onChange={(velocity) => update(i, { velocity })} />
            <button type="button" class="square dv-remove" aria-label={`Remove ${v.name}`} onClick={() => setVoices(params.voices.filter((_, j) => j !== i))}>
              <Icon name="trash" />
            </button>
          </div>
        ))}
      </div>
      <p class="hint">The ring and the lane show each voice’s rhythm; dim steps play by chance. Tap the ring to mute a voice.</p>
    </Card>
  );
}

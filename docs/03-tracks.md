# Tracks

[← The performance screen](02-performance.md) · [Manual](README.md) · Next: [Harmony →](04-harmony.md)

A track is one part (a lead, a bass line, drums) played by a *generator*
on one of your devices. Open a track by clicking its name on the
performance screen, or press its number (`1`–`9`).

## Track types

| Type | What it plays | Main settings |
| --- | --- | --- |
| **Motif** | A short theme that slowly mutates. | Density, Amount, Melody style (*Phrases*, *Long line* or *Random walk*), Range, Max leap, Chord-tone pull, Rhythm lock, Velocity |
| **Arpeggio** | Breaks up the current chord. | Direction (Up, Down, Up-down, Random), Octaves, Rests, Rate (1/16, 1/8, 1/4), Gate |
| **Bass** | Root, fifth and octave. | Density, Octave jumps, Fifths, Lead-ins, Groove, Offbeat (house-style offbeat eighths) |
| **Acid** | 303 lines with accent, slide and octaves. | Accents, Slides, Density, Octave up/down, Note variety, Gate |
| **Chords** | Voice-led chords of the progression. | Style (*Sustain* or *Pulse*), Pulses per bar, Gate, Voicing changes |
| **Drone** | Long notes on the root. | Follows (*Key root* or *Chord root*) |
| **Drums** | Euclidean voices with step chance. | Amount, Ratchets, Conditions, plus a line per drum voice |

Most types also have **Velocity variation**. Melodic tracks never store fixed notes. They store notes *relative to the
harmony*, so a melody keeps its shape while following the chords. See
[Harmony](04-harmony.md).

**Melody styles** (Motif):

- **Phrases**: short phrases that repeat, vary and close. The melody moves
  up and down with the chords.
- **Long line**: one line in the key, written across the chord changes,
  so it moves by step where the chord changes. Best with a length of 64 or
  128 steps (set the length first, then press `N` for a line written over
  all of it); notes on the beat adapt when the progression evolves. Editing
  it by hand turns it into a melody that moves with the chords.
- **Random walk**: free and unpredictable.

**Bass**: *Groove* keeps one rhythm in every bar, with a free turnaround at
the end; changes then mostly touch the pitches. *Lead-ins* sets how often the
last note before a chord change steps towards the next root.

**Chords**: *Voicing changes* sets how often a change also turns a chord
over (another note on top), also for *Sustain*.

## The track editor

![The track editor](images/track-pattern.png)

The header shows the track name (click it to rename) and the chord
progression. Three tabs, each with a key:

| Tab | Key | What's on it |
| --- | --- | --- |
| **Pattern** | `W` | Length, speed and octave; draw and edit the pattern; drum presets; earlier versions. |
| **Evolve** | `E` | Track type, what it plays, how it changes, and more settings. See [below](#the-evolve-tab). |
| **Sound** | `R` | Which synth the track plays on, its knobs, recorded motions and LFOs; **Delete track**. See [Sound and modulation](07-sound-and-modulation.md). |

Buttons on the right of the tabs:

- **Dice**: a new pattern (`N`).
- **Snowflake**: freeze or unfreeze (`F`).
- **Speaker**: mute (`M`).
- **S**: solo (`S`).

## Length, speed and octave

At the top of the *Pattern* tab. On phones they are in a closed row that
shows what is set.

- **Length (steps)**: 8, 16, 32, 64 or 128 sixteenth notes (`←` `→`). A
  longer pattern repeats the current one; a shorter one cuts it.
- **Speed**: ×2, ×1, ½ or ¼ (`Shift+←` `Shift+→`). Slow speeds suit
  chords and drones; ×2 makes fast runs and arps. The title of the card
  shows how long one pass takes.
- **Octave**: −3 to +3 (`[` `]`). Tap the number to reset it to 0. Not
  for drums.

## Evolution and freeze

Every track mutates every few bars: part of the pattern changes, the rest
stays, so the music evolves without losing its identity.

- **Amount**, on the *Evolve* tab, sets how much changes each time.
- **Change every (bars)** sets how often: 1, 2, 4, 8 or 16 bars. A change
  waits until the pattern starts again, so a long or slow pattern is never
  cut off halfway.
- **Come back after (changes)** sets when the track returns to something
  you heard before. See [Playing together](05-playing-together.md#coming-back).
- **Freeze** stops a track from changing. Frozen tracks keep their
  pattern until you unfreeze them.
- **Earlier versions** (on the *Pattern* tab) shows the last ten patterns,
  named after their place in the track's history (*A*, *A1*, *A2*…). Tap
  one to go back to it. They only last until you reload the page.

## Drawing patterns

The *Pattern* tab has an editor for **Drums**, **Motif** and **Acid**
tracks. Other types show the pattern read-only. **Any edit freezes the
track**, so your edit isn't mutated away. Unfreeze it to let it evolve
from there. **Back to generated** throws your edit away; **Clear** empties
the pattern.

### Drums

![The drum editor](images/drums-pattern.png)

- Tap a step: **hit → 50% chance → off**. Softer hits are drawn darker.
- Tap a voice name to mute that voice.
- **Tap edits: Condition** turns taps into Elektron-style *trig
  conditions*: 1:2 plays on the 1st of every 2 passes, 3:4 on the 3rd of
  every 4, and so on.
- **Tap edits: Ratchet** repeats a hit 2, 3 or 4 times within its step.
- **Ready-made grooves**, a closed row above the grid, gives one-tap grooves for the TR-8S, by genre: House (Classic
  house, Deep house, Disco, Afro house), Techno (Driving techno, Minimal,
  Hard techno rumble, Tribal toms), Acid (Acid 909), Electro & breaks
  (Electro, Funky break, UK garage 2-step, Drum & bass), Hip hop (Boom
  bap, Trap (half time), Dembow) and Ambient (Sparse pulse). A groove
  replaces the pattern and the drum voices, and freezes the track. It
  suggests a tempo but doesn't change it.

### Motif

![The motif editor](images/lead-pattern.png)

- Rows are scale degrees counted from the current chord. Highlighted rows
  are chord tones. Because notes are relative, your melody follows the
  progression.
- Tap an empty cell to add a note of the length under **New note** (1/16, 1/8,
  1/4 or 1/2). Tap a note to remove it, or tap its tail to shorten it.
- **Condition** and **Ratchet** work as for drums, on the start of a note.

### Acid

One note or rest per step, from eight scale degrees (root to octave). Tap
a cell to set the note, and tap it again for a rest. The rows below toggle
**Oct ▲**, **Oct ▼**, **Accent** and **Slide** per step. A slide needs a
note on the step before it.

## Drum voices

Drum tracks have a **Voices** row under *More settings* on the *Evolve*
tab, with one line per voice. Each voice is a euclidean rhythm, drawn as a ring and as a
lane of 16 steps; steps that only play by chance are dimmer.

![Drum voices](images/drums-generator.png)

- **Hits** (0–16), spread as evenly as possible over the bar.
- **Rotate** (0–15) shifts the rhythm.
- **Chance**: how likely each hit is to play. Drag sideways or use the arrow keys.
- **Velocity**, the same way.
- Tap the ring to mute a voice.

**+ Voice** adds a voice. **+ All TR-8S lanes** adds a lane for every
TR-8S instrument. Each voice has a name (up to six characters) and a note,
chosen from the drum machine's instrument definition; the trash button
removes it.

## The Evolve tab

![The Evolve tab](images/evolve.png)

At the top: the track type and what the track plays now (click it to open
the pattern). Then two cards with the settings you use most:

- **What it plays**: the main settings of the type, such as density and
  melody style.
- **How it changes**: how much, how often, and what the track comes back
  to. The sentence at the top says what will happen.

**More settings** are closed rows that show what is set. Click one to open
it.

| Row | What's in it |
| --- | --- |
| **Voices** | Drums only: the rhythm of each voice. |
| **Notes** | Which pitches: range, leaps, fifths, octaves, voicing changes… |
| **Rhythm and loudness** | Rhythm lock, gate, and velocity with its variation as one bar (the dot is the velocity, the band the variation). |
| **Human feel** | Timing drift, velocity drift, lay back and kick drum. |
| **Other tracks** | Listens to, and call and response. |

When a track plays a written pattern (from a template, or drawn by you),
the settings that mostly shape generated patterns are dimmed. They still
work. **Use generated pattern** replaces the written one.

The control follows the kind of value: percentages are knobs (drag up or
down, Shift for fine, or use the arrow keys), a few whole numbers are a row
of buttons, the melody range is a ladder of scale degrees, and pulses per
bar are blocks you tap.

## Which synth it plays on

At the top of the *Sound* tab, pick a built-in synth or one of your
devices. Devices are set up once under [Devices](08-devices.md). Without
devices, choose a **MIDI port** and **Channel** directly.

Next: [Harmony →](04-harmony.md)

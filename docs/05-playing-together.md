# Playing together

[← Harmony](04-harmony.md) · [Manual](README.md) · Next: [Sound and modulation →](07-sound-and-modulation.md)

Tracks can do more than play next to each other: they can sound played
by hand, make room for each other, and take turns.

## Human feel

Under *More settings* on a track's *Evolve* tab.

![Human feel](images/feel.png)

- **Timing drift**: small random timing changes, up to ±18 ms.
- **Velocity drift**: small random velocity changes.
- **Lay back**: plays up to 25 ms behind the beat.
- **Kick drum** (bass and acid tracks only):
  - *Ignore* (default) plays as written.
  - *Make room* moves a bass note that lands on a kick to the next step.
    If that step is taken, the note is left out.
  - *Duck* plays it softer, like sidechain compression.

## Coming back

**Come back after (changes)**, in the *How it changes* card on the *Evolve*
tab: after 2, 3, 4 or 6 changes, the track comes back to something you have
heard before. This gives it a recognisable hook. Choose what it returns to:

- **Same theme**: the pattern it started with. In between, it mutates freely.
- **Growing theme** (default for new tracks and templates): every
  variation is made from the theme, each a little further away, with
  techniques composers use: moving a phrase up or down, turning it upside
  down, a new ending, ornaments, thinning out, repeating a fragment. Then
  the theme returns. Every second round the theme itself moves on a
  little, and after eight rounds the original comes home. *Amount* sets
  how far the variations go. Best for long sets.
- **Earlier version**: a random one from its recent history.

With *Never*, a track keeps drifting and does not come back.

## Listens to

**Listens to** lets a track react to what other tracks play on the same
step, live, and also after they mutate. It is under
*More settings*, *Other tracks* on the *Evolve* tab.

![Listens to, and call and response](images/other-tracks.png)

1. Pick the tracks to listen to.
2. Choose the **Rhythm**:
   - *Own rhythm*: the rhythm isn't affected.
   - *Make room*: rest where they play. A bass that makes room for the
     lead fills the gaps between its notes.
   - *Play along*: play together with them (a little louder) and rest in
     between.
3. **Different note** (melodic tracks): on the beat, move to a chord tone
   the others aren't playing, so two parts don't double each other.
4. **Strength** sets how strictly the rules apply.

Muted tracks aren't heard. The pattern view shows the track's own
pattern; the listening happens as it plays.

## Song arc

The song arc is one slow curve that all tracks share: the music builds up
to a peak and comes down again, over **32, 64 or 128 bars**. It is under
*More settings* on the *Harmony* screen; **Depth** sets how strongly you hear it. Templates
have it on at 40%.

- When it is quiet, tracks play softer and leave out weak notes. Notes on
  the beat always stay.
- Towards the peak, melodies climb and their variations go further.
- In the last bars, one melody or arpeggio rests; each time another one.
- Tracks change one after another instead of all at once.

## Call and response

Two tracks take turns, phrase by phrase: the call plays a phrase, and the
response answers in the gap after it. It is under
*More settings*, *Other tracks* on the *Evolve* tab.

- **Role**: *Always plays*, *Call* or *Response*. Give the other track
  the opposite role.
- **Phrase length (bars)**: 1, 2 or 4.
- **Answer with** (response tracks): the track's own pattern, or the
  phrase of the calling track.
- **Transform**: how the answer changes the call: *Echo*, *Invert*,
  *Up a third*, *Down a fourth* or *Reverse*.

If the calling track still plays all the time, the card offers **Make
*track* the call**.

The *Conversation* template shows this in action.

Next: [Sound and modulation →](07-sound-and-modulation.md)

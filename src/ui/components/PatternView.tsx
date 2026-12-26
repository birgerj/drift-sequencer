import { useEffect, useRef } from 'preact/hooks';
import type { Pattern } from '../../core/pattern/pattern';
import { answerPattern, type AnswerTransform } from '../../core/engine/phrasing';
import { normalizeRate, shiftRegister } from '../../core/engine/trackRuntime';
import { resolvePitch } from '../../core/pattern/resolve';
import type { Harmony } from '../../core/theory/harmony';
import type { DrumParams } from '../../core/generators/drumGenerator';
import { noteName } from '../../core/theory/note';
import type { TrackState } from '../../state/project';
import { store } from '../store';
import { cssVar } from '../cssVar';

interface Props {
  track: TrackState;
  pattern: Pattern;
  harmony: Harmony;
  /** Fixed height in pixels; without it the canvas fills its (positioned) parent. */
  height?: number;
  showLabels?: boolean;
  /** Low overview rows: only drum voices that play, and long sounding notes tinted instead of white. */
  overview?: boolean;
}

// Colours come from the tokens in styles.css.
const BG = () => cssVar('--canvas-bg');
const GRID = () => cssVar('--canvas-grid');
const BEAT = () => cssVar('--canvas-beat');
const BAR = () => cssVar('--canvas-bar');
const LABEL = () => cssVar('--canvas-label');
const HOT = () => cssVar('--canvas-hot', '#fff');

/**
 * Canvas piano roll (melodic tracks) or step grid (drums) with a live
 * playhead. Redraws only when the step or the pattern changes.
 */
export function PatternView({ track, pattern, harmony, height, showLabels, overview }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ track, pattern, harmony, showLabels, overview });
  propsRef.current = { track, pattern, harmony, showLabels, overview };

  useEffect(() => {
    const canvas = canvasRef.current!;
    let width = 0;
    let h = 0;
    let lastKey = '';
    let raf = 0;
    const ro = new ResizeObserver(() => {
      width = canvas.clientWidth;
      h = height ?? canvas.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(h * dpr);
      lastKey = '';
    });
    ro.observe(canvas);

    let lastInputs: unknown[] = [];
    const frame = () => {
      const { track: t, showLabels: labels, overview: low } = propsRef.current;
      // Read live engine state so mutations show up the moment they happen.
      const own = store.sequencer.track(t.id)?.pattern ?? propsRef.current.pattern;
      // A responder that answers another track shows the answer it will play.
      const answer = t.phrase?.role === 'response' ? t.phrase.answer : undefined;
      const source = answer ? store.sequencer.track(answer.from)?.pattern : undefined;
      const p = answer && source ? cachedAnswer(source, answer.transform, store.project.stepsPerBar, t.phrase!.bars) : own;
      const harm = store.sequencer.currentHarmony ?? propsRef.current.harmony;
      const step = store.sequencer.playing ? store.live.step : -1;
      const key = `${step}|${width}`;
      const inputs = [p, t, harm];
      if (key !== lastKey || inputs.some((x, i) => x !== lastInputs[i])) {
        lastKey = key;
        lastInputs = inputs;
        draw(canvas, width, h, t, p, harm, step, !!labels, !!low);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [height]);

  return <canvas ref={canvasRef} class="pattern-view" style={height === undefined ? undefined : { height: `${height}px` }} aria-label={`${track.name} pattern`} role="img" />;
}

let answerCache: { key: unknown[]; pattern: Pattern } | undefined;
function cachedAnswer(source: Pattern, transform: AnswerTransform, stepsPerBar: number, bars: number): Pattern {
  const key = [source, transform, stepsPerBar, bars];
  if (!answerCache || answerCache.key.some((k, i) => k !== key[i])) {
    answerCache = { key, pattern: answerPattern(source, transform, stepsPerBar, bars) };
  }
  return answerCache.pattern;
}

function draw(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  track: TrackState,
  pattern: Pattern,
  harmony: Harmony,
  step: number,
  labels: boolean,
  overview: boolean,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx || width === 0) return;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = BG();
  ctx.fillRect(0, 0, width, height);

  const len = pattern.lengthSteps;
  const stepsPerBar = store.project.stepsPerBar;
  const labelW = labels ? 40 : 0;
  const w = width - labelW;
  const sx = (s: number) => labelW + (s / len) * w;
  // The pattern step at this global step (tracks can run at ×2, ½, ¼).
  const rate = normalizeRate(track.rate);
  const ps = step >= 0 ? Math.floor(step * rate) : -1;
  const local = ps >= 0 ? ps % len : -1;
  const color = track.color;

  // Grid
  for (let s = 0; s <= len; s++) {
    ctx.fillStyle = s % stepsPerBar === 0 ? BAR() : s % 4 === 0 ? BEAT() : GRID();
    ctx.fillRect(Math.round(sx(s)), 0, 1, height);
  }

  if (track.generator.type === 'drums') {
    const all = (track.generator.params as DrumParams).voices;
    const played = new Set(pattern.events.map((e) => (e.pitch.kind === 'fixed' ? e.pitch.note : -1)));
    const voices = overview ? all.filter((v) => played.has(v.note)) : all;
    const rowH = height / Math.max(overview ? 4 : 1, voices.length);
    const inset = Math.min(2, rowH * 0.15); // low rows keep most of their height
    voices.forEach((v, row) => {
      const y = row * rowH;
      if (labels) {
        ctx.fillStyle = LABEL();
        ctx.font = '11px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.name, 4, y + rowH / 2);
      }
      for (const e of pattern.events) {
        if (e.pitch.kind !== 'fixed' || e.pitch.note !== v.note) continue;
        const gapX = Math.min(1.5, (w / len) * 0.15);
        const x = sx(e.step) + gapX;
        const cw = w / len - 2 * gapX;
        ctx.globalAlpha = 0.35 + 0.65 * (e.probability ?? 1);
        ctx.fillStyle = e.step === local ? HOT() : color;
        const r = e.ratchet ?? 1;
        if (r > 1) {
          // Ratchets: split the cell into r slices.
          const gap = 1.5;
          const sw = (cw - gap * (r - 1)) / r;
          for (let i = 0; i < r; i++) roundRect(ctx, x + i * (sw + gap), y + inset, sw, rowH - 2 * inset, 2);
        } else roundRect(ctx, x, y + inset, cw, rowH - 2 * inset, 3);
        if (e.condition && cw >= 16 && rowH >= 11) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = cssVar('--on-accent');
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${e.condition.on}:${e.condition.every}`, x + cw / 2, y + rowH / 2);
          ctx.textAlign = 'start';
        }
      }
      ctx.globalAlpha = 1;
    });
  } else {
    const blockStart = ps >= 0 ? Math.floor(ps / len) * len : 0;
    const state = {};
    const reg = shiftRegister(track.register, track.octave ?? 0);
    const resolved = pattern.events.map((e) => {
      const bar = Math.floor((blockStart + e.step) / rate / stepsPerBar);
      return { e, notes: resolvePitch(e.pitch, store.sequencer.harmonyAt(bar), reg, state) };
    });
    const all = resolved.flatMap((r) => r.notes);
    if (all.length) {
      const lo = Math.min(...all) - 1;
      const hi = Math.max(...all) + 1;
      const span = Math.max(12, hi - lo + 1);
      const mid = (lo + hi) / 2;
      const bottom = Math.round(mid - span / 2);
      const rowH = height / span;
      const y = (n: number) => height - (n - bottom + 1) * rowH;
      if (labels) {
        ctx.fillStyle = LABEL();
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        for (let n = bottom; n < bottom + span; n++) {
          if (harmony.scale.contains(n) && n % 12 === harmony.scale.root % 12) ctx.fillText(noteName(n), 4, y(n) + rowH / 2);
        }
      }
      const acid = track.generator.type === 'acid';
      let prev: { x: number; y: number } | undefined;
      for (const { e, notes } of resolved) {
        const active = local >= e.step && local < e.step + e.length;
        const n0 = notes[0];
        // Acid: slides drawn as a line from the previous note, accents brighter.
        if (acid && e.slide && prev && n0 !== undefined) {
          ctx.globalAlpha = 0.8;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(sx(e.step) + 1, y(n0) + rowH / 2);
          ctx.stroke();
        }
        ctx.globalAlpha = acid && !e.accent ? 0.55 : 1;
        // A pad that always sounds would always be white.
        const held = overview && e.length >= stepsPerBar - 1;
        ctx.fillStyle = active && !held ? HOT() : color;
        for (const n of notes) {
          roundRect(ctx, sx(e.step) + 1, y(n) + 1, Math.max(3, (e.length / len) * w - 2), Math.max(overview ? 3 : 2, rowH - 2), 2);
        }
        if (active && held) {
          ctx.globalAlpha = 0.4;
          ctx.fillStyle = HOT();
          for (const n of notes) roundRect(ctx, sx(e.step) + 1, y(n) + 1, Math.max(3, (e.length / len) * w - 2), Math.max(overview ? 3 : 2, rowH - 2), 2);
        }
        ctx.globalAlpha = 1;
        if (n0 !== undefined) prev = { x: sx(e.step) + Math.max(3, (e.length / len) * w - 2), y: y(n0) + rowH / 2 };
      }
    }
  }

  if (local >= 0) {
    ctx.fillStyle = cssVar('--text');
    ctx.fillRect(Math.round(sx(local)), 0, 2, height);
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
  ctx.fill();
}

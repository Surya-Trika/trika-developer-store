'use client';

import { useState } from 'react';
import { FONT_OPTIONS, fontStackFor, type ThemeFont } from '@trika/page-schema';

interface ThemeValues {
  primary: string;
  accent: string;
  background: string;
  text: string;
  font: ThemeFont;
  radius: number;
}

interface ColorPattern {
  id: string;
  name: string;
  primary: string;
  accent: string;
  background: string;
  text: string;
  font?: ThemeFont;
  radius?: number;
}

const COLOR_PATTERNS: ColorPattern[] = [
  { id: 'obsidian', name: 'Obsidian Glass', primary: '#818cf8', accent: '#22d3ee', background: '#070913', text: '#eef1ff', font: 'sans', radius: 14 },
  { id: 'atelier', name: 'Atelier Cream', primary: '#1f1d1b', accent: '#b5838d', background: '#faf7f2', text: '#1f1d1b', font: 'serif', radius: 4 },
  { id: 'cyber', name: 'Cyber Cyan', primary: '#38bdf8', accent: '#a855f7', background: '#090d16', text: '#f1f5f9', font: 'sans', radius: 12 },
  { id: 'botanica', name: 'Emerald Dark', primary: '#34d399', accent: '#a3e635', background: '#071510', text: '#ecfdf5', font: 'sans', radius: 14 },
  { id: 'velvet', name: 'Velvet Gold', primary: '#d4af37', accent: '#f59e0b', background: '#0b0b0f', text: '#f4f4f5', font: 'serif', radius: 10 },
  { id: 'nordic', name: 'Nordic Slate', primary: '#0f172a', accent: '#3b82f6', background: '#f8fafc', text: '#0f172a', font: 'sans', radius: 8 },
  { id: 'terracotta', name: 'Warm Clay', primary: '#9a3412', accent: '#ea580c', background: '#fffaf5', text: '#1c1917', font: 'sans', radius: 10 },
  { id: 'aurora', name: 'Indigo Aurora', primary: '#4f46e5', accent: '#06b6d4', background: '#ffffff', text: '#0f172a', font: 'sans', radius: 12 },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function shiftHue(hex: string, deg: number): string {
  const [r0, g0, b0] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r0, g0, b0);
  const min = Math.min(r0, g0, b0);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === r0) h = ((g0 - b0) / d + (g0 < b0 ? 6 : 0)) / 6;
    else if (max === g0) h = ((b0 - r0) / d + 2) / 6;
    else h = ((r0 - g0) / d + 4) / 6;
  }
  const nh = (((h * 360 + deg) % 360) + 360) % 360 / 360;
  if (s === 0) return rgbToHex(l * 255, l * 255, l * 255);
  const hue2rgb = (p: number, q: number, t0: number) => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return rgbToHex(hue2rgb(p, q, nh + 1 / 3) * 255, hue2rgb(p, q, nh) * 255, hue2rgb(p, q, nh - 1 / 3) * 255);
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function ThemePatternEditor({ initialTheme }: { initialTheme: ThemeValues }) {
  const [theme, setTheme] = useState<ThemeValues>(initialTheme);

  const ratio = contrastRatio(theme.background, theme.text);
  const ratioOk = ratio >= 4.5;

  function applyPattern(p: ColorPattern) {
    setTheme((prev) => ({
      primary: p.primary,
      accent: p.accent,
      background: p.background,
      text: p.text,
      font: p.font ?? prev.font,
      radius: p.radius ?? prev.radius,
    }));
  }

  function invertPolarity() {
    setTheme((prev) => ({ ...prev, background: prev.text, text: prev.background }));
  }

  function swapPrimaryAccent() {
    setTheme((prev) => ({ ...prev, primary: prev.accent, accent: prev.primary }));
  }

  function rotatePalette(deg: number) {
    setTheme((prev) => ({
      ...prev,
      primary: shiftHue(prev.primary, deg),
      accent: shiftHue(prev.accent, deg),
    }));
  }

  return (
    <div className="st-pattern-editor">
      <div className="st-pattern-block">
        <div className="st-pattern-head">
          <strong>Color pattern presets</strong>
          <span className={`st-contrast ${ratioOk ? 'is-ok' : 'is-warn'}`}>
            Contrast {ratio.toFixed(1)}:1 {ratioOk ? '· WCAG AA' : '· Low'}
          </span>
        </div>
        <div className="st-patterns">
          {COLOR_PATTERNS.map((p) => {
            const active =
              theme.primary.toLowerCase() === p.primary.toLowerCase() &&
              theme.accent.toLowerCase() === p.accent.toLowerCase() &&
              theme.background.toLowerCase() === p.background.toLowerCase();
            return (
              <button
                key={p.id}
                type="button"
                className={`st-pattern-chip ${active ? 'is-active' : ''}`}
                onClick={() => applyPattern(p)}
                title={`Apply ${p.name}`}
              >
                <span className="st-pattern-swatches" aria-hidden="true">
                  <span style={{ background: p.background }} />
                  <span style={{ background: p.primary }} />
                  <span style={{ background: p.accent }} />
                  <span style={{ background: p.text }} />
                </span>
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="st-pattern-block">
        <strong>Pattern modifiers</strong>
        <div className="st-modifiers">
          <button type="button" className="st-mod-btn" onClick={invertPolarity}>⇄ Invert light/dark</button>
          <button type="button" className="st-mod-btn" onClick={swapPrimaryAccent}>⇆ Swap primary/accent</button>
          <button type="button" className="st-mod-btn" onClick={() => rotatePalette(-30)}>↺ Hue −30°</button>
          <button type="button" className="st-mod-btn" onClick={() => rotatePalette(30)}>↻ Hue +30°</button>
          <button type="button" className="st-mod-btn" onClick={() => setTheme(initialTheme)}>Reset</button>
        </div>
      </div>

      <div
        className="st-mini-preview"
        style={{
          background: theme.background,
          color: theme.text,
          borderRadius: `${theme.radius}px`,
          fontFamily: fontStackFor(theme.font),
        }}
      >
        <span className="st-mini-preview__badge" style={{ background: `${theme.accent}24`, color: theme.accent }}>
          Live pattern preview
        </span>
        <strong>Headline &amp; surface contrast</strong>
        <div className="st-mini-preview__actions">
          <span className="st-mini-preview__btn" style={{ background: theme.primary, color: theme.background, borderRadius: `${theme.radius}px` }}>
            Primary CTA
          </span>
          <span className="st-mini-preview__btn" style={{ background: theme.accent, color: '#ffffff', borderRadius: `${theme.radius}px` }}>
            Accent badge
          </span>
        </div>
      </div>

      <div className="st-theme-grid">
        {(['primary', 'accent', 'background', 'text'] as const).map((k) => (
          <label key={k} className="st-field">
            <span>{k.charAt(0).toUpperCase() + k.slice(1)} <code className="st-code">{theme[k]}</code></span>
            <input
              type="color"
              name={k}
              value={theme[k]}
              onChange={(e) => setTheme((prev) => ({ ...prev, [k]: e.target.value }))}
            />
          </label>
        ))}
        <label className="st-field">
          Business font
          <select
            name="font"
            value={theme.font}
            onChange={(e) => setTheme((prev) => ({ ...prev, font: e.target.value as ThemeFont }))}
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label} · {f.category}
              </option>
            ))}
          </select>
        </label>
        <label className="st-field">
          Corner radius (px)
          <input
            type="number"
            name="radius"
            min={0}
            max={24}
            value={theme.radius}
            onChange={(e) => setTheme((prev) => ({ ...prev, radius: Number(e.target.value) || 0 }))}
          />
        </label>
      </div>
    </div>
  );
}

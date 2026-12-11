import 'server-only';
import { z } from 'zod';
import { providersFor, type ProviderChoice } from '@trika/ai';
import type { Section, SitePurpose, Template, Theme } from '@trika/page-schema';

/** Text props the AI may rewrite. Everything else (structure, data bindings) stays from the template. */
const TEXT_KEYS = ['logo', 'text', 'eyebrow', 'heading', 'subheading', 'ctaLabel', 'body', 'addToCartLabel', 'checkoutLabel', 'note'] as const;
const MAX_LEN: Record<string, number> = { logo: 24, eyebrow: 40, ctaLabel: 28, addToCartLabel: 24, checkoutLabel: 24, heading: 80, text: 160, subheading: 160, note: 120, body: 600 };

type FieldMap = Record<string, Record<string, string>>;

export interface Brief {
  brandName: string;
  purpose: SitePurpose;
  description: string;
}

export interface GeneratedSite {
  theme: Theme;
  chrome: Template['chrome'];
  pages: Template['pages'];
  /** Which provider wrote the copy, or "template" when none did. */
  generatedBy: string;
  warnings: string[];
}

/** Every section in the template, keyed "chrome.<id>" or "<pageId>.<id>". */
function sectionsByKey(t: Template): [string, Section][] {
  return [
    ...[...t.chrome.header, ...t.chrome.footer].map((s) => [`chrome.${s.id}`, s] as [string, Section]),
    ...t.pages.flatMap((p) => p.sections.map((s) => [`${p.id}.${s.id}`, s] as [string, Section])),
  ];
}

/** The template's current text, which the AI rewrites field by field. */
export function editableFields(t: Template): FieldMap {
  const out: FieldMap = {};
  for (const [key, s] of sectionsByKey(t)) {
    const fields = Object.fromEntries(
      TEXT_KEYS.filter((k) => typeof s.props[k] === 'string').map((k) => [k, s.props[k] as string]),
    );
    if (Object.keys(fields).length) out[key] = fields;
  }
  return out;
}

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const ReplySchema = z.object({
  theme: z.object({ primary: hex, accent: hex, background: hex, text: hex }).partial().optional(),
  copy: z.record(z.string(), z.record(z.string(), z.string())).default({}),
});

/* ---- Colour contrast (WCAG) so AI colours never make text unreadable ---- */
function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function buildPrompt(brief: Brief, t: Template, fields: FieldMap): { system: string; prompt: string } {
  const system = [
    'You write storefront copy and pick brand colours for an e-commerce site builder.',
    'Reply with one JSON object only: {"theme": {"primary","accent","background","text"}, "copy": {<sectionKey>: {<field>: <text>}}}.',
    'Use exactly the section keys and field names you are given; do not add new ones.',
    'Colours are 6-digit hex codes. Text must be readable on background, and background must be readable on primary.',
    'Keep each text short and in the length limits given. Do not invent prices, discounts, delivery promises or awards unless the brief states them.',
    'Write in the same language as the brand description.',
  ].join('\n');
  const prompt = JSON.stringify(
    {
      brand: brief.brandName,
      sitePurpose: brief.purpose,
      description: brief.description,
      template: { name: t.name, style: t.description, currentTheme: t.theme },
      lengthLimits: MAX_LEN,
      fieldsToRewrite: fields,
    },
    null,
    2,
  );
  return { system, prompt };
}

/** Applies validated AI output to a copy of the template. Unknown keys and over-long text are dropped. */
function apply(t: Template, brief: Brief, reply: z.infer<typeof ReplySchema> | null, warnings: string[]) {
  const copy = structuredClone(t);
  const fields = editableFields(t);

  for (const [key, section] of sectionsByKey(copy)) {
    const allowed = fields[key];
    const proposed = reply?.copy[key];
    if (!allowed || !proposed) continue;
    for (const [field, value] of Object.entries(proposed)) {
      const text = value.trim();
      if (!(field in allowed) || !text) continue;
      if (text.length > (MAX_LEN[field] ?? 200)) {
        warnings.push(`Kept template text for ${key}.${field} (AI text too long)`);
        continue;
      }
      section.props[field] = text;
    }
  }

  // The brand name always goes in the header, whatever the AI wrote.
  for (const [, section] of sectionsByKey(copy)) {
    if (section.component === 'site-header') section.props['logo'] = brief.brandName.toUpperCase().slice(0, 24);
    if (section.component === 'site-footer' && typeof section.props['note'] === 'string') {
      section.props['note'] = `© ${brief.brandName}`;
    }
  }

  let theme = copy.theme;
  if (reply?.theme) {
    const proposed = { ...copy.theme, ...reply.theme };
    const readable = contrast(proposed.text, proposed.background) >= 4.5 && contrast(proposed.background, proposed.primary) >= 4.5;
    if (readable) theme = proposed;
    else warnings.push('Kept template colours (AI colours failed the contrast check)');
  }
  return { theme, chrome: copy.chrome, pages: copy.pages };
}

/**
 * Writes brand copy and colours for a template. Tries each provider in turn;
 * if all fail (or none is chosen) the template's own copy is used, so a store
 * is always created.
 */
export async function generateSite(brief: Brief, template: Template, choice: ProviderChoice): Promise<GeneratedSite> {
  const warnings: string[] = [];
  const fields = editableFields(template);
  const { system, prompt } = buildPrompt(brief, template, fields);

  const env = {
    GEMINI_API_KEY: process.env['GEMINI_API_KEY'],
    GEMINI_MODEL: process.env['GEMINI_MODEL'],
    GEMINI_BASE_URL: process.env['GEMINI_BASE_URL'],
    OLLAMA_URL: process.env['OLLAMA_URL'],
    OLLAMA_MODEL: process.env['OLLAMA_MODEL'],
    AI_TIMEOUT_MS: process.env['AI_TIMEOUT_MS'],
  };
  for (const provider of providersFor(choice, env)) {
    try {
      const reply = ReplySchema.parse(await provider.generateJson(system, prompt));
      return { ...apply(template, brief, reply, warnings), generatedBy: provider.label, warnings };
    } catch (error) {
      warnings.push(`${provider.label} failed: ${(error as Error).message.slice(0, 200)}`);
    }
  }
  if (choice !== 'none') warnings.push('No AI provider answered, so the template copy was used.');
  return { ...apply(template, brief, null, warnings), generatedBy: 'template', warnings };
}

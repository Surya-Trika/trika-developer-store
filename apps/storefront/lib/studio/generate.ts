import 'server-only';
import { z } from 'zod';
import { providersFor, type ProviderChoice } from '@trika/ai';
import type { Section, SitePurpose, Template, Theme } from '@trika/page-schema';

export const DRIBBBLE_UI_REFERENCE_URL = 'https://dribbble.com/tags/ui';
export const DESIGN_SYSTEM_REFERENCES = [
  'https://ui.shadcn.com/docs/ai-elements',
  'https://ui.aceternity.com/components',
  DRIBBBLE_UI_REFERENCE_URL,
];

/** Text props the AI may rewrite. Everything else (structure, data bindings) stays from the template. */
const TEXT_KEYS = ['logo', 'text', 'eyebrow', 'heading', 'subheading', 'ctaLabel', 'body', 'addToCartLabel', 'checkoutLabel', 'note'] as const;
const MAX_LEN: Record<string, number> = { logo: 24, eyebrow: 40, ctaLabel: 28, addToCartLabel: 24, checkoutLabel: 24, heading: 80, text: 160, subheading: 160, note: 120, body: 600 };

type FieldMap = Record<string, Record<string, string>>;

export interface Brief {
  brandName: string;
  logo?: string;
  logoUrl?: string;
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
  theme: z
    .object({
      primary: hex,
      accent: hex,
      background: hex,
      text: hex,
      font: z.enum(['sans', 'serif']),
      radius: z.number().int().min(0).max(16),
    })
    .partial()
    .optional(),
  copy: z.record(z.string(), z.record(z.string(), z.string())).default({}),
});

const TemplatePickSchema = z.object({
  templateId: z.string(),
  reason: z.string().optional(),
});

function aiEnv() {
  return {
    GEMINI_API_KEY: process.env['GEMINI_API_KEY'],
    GEMINI_MODEL: process.env['GEMINI_MODEL'],
    GEMINI_BASE_URL: process.env['GEMINI_BASE_URL'],
    ANTHROPIC_API_KEY: process.env['ANTHROPIC_API_KEY'],
    ANTHROPIC_MODEL: process.env['ANTHROPIC_MODEL'],
    ANTHROPIC_BASE_URL: process.env['ANTHROPIC_BASE_URL'],
    OLLAMA_URL: process.env['OLLAMA_URL'],
    OLLAMA_MODEL: process.env['OLLAMA_MODEL'],
    AI_TIMEOUT_MS: process.env['AI_TIMEOUT_MS'],
  };
}

/**
 * Optionally reads public UI shot titles from the Dribbble UI tag page as
 * design cues. Fails silently (timeout/network/block) so store creation never stalls.
 */
async function fetchDribbbleUiTrends(url = DRIBBBLE_UI_REFERENCE_URL): Promise<string[]> {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const matches = [...html.matchAll(/alt="([^"]{8,80})"/g)]
      .map((m) => m[1]?.trim() ?? '')
      .filter((t) => t && !/dribbble|avatar|logo|profile/i.test(t));
    return [...new Set(matches)].slice(0, 8);
  } catch {
    return [];
  }
}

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

function chunkFields(fields: FieldMap, maxSections = 6): FieldMap[] {
  const entries = Object.entries(fields);
  const batches: FieldMap[] = [];
  for (let i = 0; i < entries.length; i += maxSections) {
    batches.push(Object.fromEntries(entries.slice(i, i + maxSections)));
  }
  return batches.length ? batches : [{}];
}

function buildPrompt(
  brief: Brief,
  t: Template,
  fields: FieldMap,
  trends: string[],
  includeTheme: boolean,
): { system: string; prompt: string } {
  const shape = includeTheme
    ? '{"theme":{"primary","accent","background","text","font","radius"},"copy":{<sectionKey>:{<field>:<text>}}}'
    : '{"copy":{<sectionKey>:{<field>:<text>}}}';
  const system = [
    'E-commerce UI design engine and copywriter.',
    `Visual direction inspired by ${DRIBBBLE_UI_REFERENCE_URL}.`,
    `Reply with one JSON object only: ${shape}.`,
    ...(includeTheme
      ? [
          'font: "sans"|"serif"; radius: integer 0..16; colours: 6-digit hex with readable contrast (>=4.5:1).',
        ]
      : []),
    'Keep exact section keys and field names. Stay within lengthLimits. Same language as description.',
  ].join('\n');
  const prompt = JSON.stringify({
    brand: brief.brandName,
    sitePurpose: brief.purpose,
    description: brief.description,
    ...(includeTheme
      ? {
          designReference: DRIBBBLE_UI_REFERENCE_URL,
          ...(trends.length ? { uiTrends: trends.slice(0, 5) } : {}),
          template: { name: t.name, style: t.description, currentTheme: t.theme },
        }
      : {}),
    lengthLimits: MAX_LEN,
    fieldsToRewrite: fields,
  });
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

  // The brand name/logo always goes in the header, whatever the AI wrote.
  for (const [, section] of sectionsByKey(copy)) {
    if (section.component === 'site-header') {
      section.props['logo'] = (brief.logo?.trim() || brief.brandName).toUpperCase().slice(0, 24);
      if (brief.logoUrl?.trim()) section.props['logoUrl'] = brief.logoUrl.trim();
    }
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
 * Selects the best matching template for a brand brief using the AI design engine
 * with Dribbble UI reference inspiration. Falls back to the first template if AI is off or fails.
 */
export async function selectTemplateWithAi(
  brief: Brief,
  available: Template[],
  choice: ProviderChoice,
): Promise<{ template: Template; reason?: string; warning?: string }> {
  const fallback = available[0];
  if (!fallback) throw new Error(`No templates available for ${brief.purpose}`);
  if (available.length === 1 || choice === 'none') {
    return {
      template: fallback,
      warning: choice === 'none' ? 'No AI provider selected, so the default template was used.' : undefined,
    };
  }

  const trends = await fetchDribbbleUiTrends();
  const system = [
    'You are an e-commerce template selection and UI design engine.',
    `Use modern UI design patterns from ${DRIBBBLE_UI_REFERENCE_URL} to choose the best template for the brand.`,
    'Reply with one JSON object only: {"templateId": "<id>", "reason": "<one short sentence>"}.',
    'templateId MUST be one of the provided template ids.',
  ].join('\n');
  const prompt = JSON.stringify(
    {
      brand: brief.brandName,
      sitePurpose: brief.purpose,
      description: brief.description,
      designReference: DRIBBBLE_UI_REFERENCE_URL,
      ...(trends.length ? { uiTrends: trends } : {}),
      templates: available.map((t) => ({ id: t.id, name: t.name, description: t.description, theme: t.theme })),
    },
    null,
    2,
  );

  for (const provider of providersFor(choice, aiEnv())) {
    try {
      const pick = TemplatePickSchema.parse(await provider.generateJson(system, prompt));
      const matched = available.find((t) => t.id === pick.templateId);
      if (matched) return { template: matched, reason: pick.reason };
    } catch {
      // Try next provider or fall back to default template.
    }
  }
  return { template: fallback, warning: 'AI template selection unavailable, so the default template was used.' };
}

/**
 * Writes brand copy and colours for a template. Tries each provider in turn;
 * if all fail (or none is chosen) the template's own copy is used, so a store
 * is always created.
 */
export async function generateSite(brief: Brief, template: Template, choice: ProviderChoice): Promise<GeneratedSite> {
  const warnings: string[] = [];
  const fields = editableFields(template);
  const batches = chunkFields(fields, 6);
  const trends = choice === 'none' ? [] : await fetchDribbbleUiTrends();

  for (const provider of providersFor(choice, aiEnv())) {
    try {
      let mergedTheme: z.infer<typeof ReplySchema>['theme'];
      const mergedCopy: Record<string, Record<string, string>> = {};

      for (let i = 0; i < batches.length; i++) {
        const { system, prompt } = buildPrompt(brief, template, batches[i]!, trends, i === 0);
        const part = ReplySchema.parse(await provider.generateJson(system, prompt));
        if (i === 0 && part.theme) mergedTheme = part.theme;
        Object.assign(mergedCopy, part.copy);
      }

      const reply = { theme: mergedTheme, copy: mergedCopy };
      return { ...apply(template, brief, reply, warnings), generatedBy: provider.label, warnings };
    } catch (error) {
      warnings.push(`${provider.label} failed: ${(error as Error).message.slice(0, 200)}`);
    }
  }
  if (choice !== 'none') warnings.push('No AI provider answered, so the template copy was used.');
  return { ...apply(template, brief, null, warnings), generatedBy: 'template', warnings };
}

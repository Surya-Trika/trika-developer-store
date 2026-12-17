import 'server-only';
import { componentRegistry } from '@trika/components';
import { ADDABLE } from '../../../../lib/builder/fields';

export interface AiSectionProposal {
  component: string;
  label: string;
  summary: string;
  props: Record<string, unknown>;
}

const ALLOWED_COMPONENTS = Object.keys(ADDABLE).filter((k) => !k.startsWith('cms-'));

function extractTopicTitle(prompt: string): string {
  const stripped = prompt
    .trim()
    .replace(/^(please\s+)?(create|add|make|build|generate|design|write)\s+(a|an|the|new)?\s*/i, '')
    .replace(/\s+(component|section|block|widget|module|area)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = (stripped || prompt.trim()).slice(0, 60);
  return base.replace(/\b\w/g, (c) => c.toUpperCase());
}

function fallbackProposal(prompt: string, storeName: string): AiSectionProposal {
  const lower = prompt.toLowerCase();
  const title = extractTopicTitle(prompt);

  if (/locator|store\s*location|map|branch|dealer|showroom|address/.test(lower)) {
    return {
      component: 'bento-grid',
      label: componentRegistry['bento-grid']?.label ?? 'Bento grid',
      summary: `Created a "${title}" section with store locations & hours.`,
      props: {
        heading: title,
        subheading: `Find ${storeName} retail stores, pickup counters, and opening hours near you.`,
        items: [
          { title: 'Downtown Flagship · Interactive Map', description: '420 Market St, Suite 100 · Mon–Sat 9am–8pm · Same-day pickup', badge: 'Flagship', href: '/contact' },
          { title: 'Westside Showroom', description: '1180 Oak Blvd · Mon–Sun 10am–7pm · Free parking available', badge: 'Open Now', href: '/contact' },
          { title: 'North Hub & Service Desk', description: '75 Pine Ave · Mon–Fri 8am–6pm · Repairs & returns', badge: 'Pickup', href: '/contact' },
          { title: 'Get Directions & Hours', description: 'Call our store concierge or book an in-store appointment.', badge: 'Map', href: '/contact' },
        ],
      },
    };
  }

  const pick = (): string => {
    if (/faq|question|help|shipping|return/.test(lower)) return 'faq-list';
    if (/review|testimonial|customer|rating|social proof/.test(lower)) return 'testimonials';
    if (/stat|metric|number|kpi|trust/.test(lower)) return 'stats-band';
    if (/newsletter|subscribe|email|waitlist|drop/.test(lower)) return 'newsletter-box';
    if (/bento|showcase|highlight|grid|card/.test(lower)) return 'bento-grid';
    if (/feature|benefit|why|promise|usp/.test(lower)) return 'feature-strip';
    if (/spotlight|story|about|editorial|brand/.test(lower)) return 'media-spotlight';
    if (/product|bestseller|trending|catalog|shop/.test(lower)) return 'product-grid';
    if (/category|categories|collection/.test(lower)) return 'category-tiles';
    if (/hero|banner|sale|promo|launch/.test(lower)) return 'hero';
    return 'rich-text';
  };

  const component = ALLOWED_COMPONENTS.includes(pick()) ? pick() : 'rich-text';
  const baseProps = { ...(ADDABLE[component]?.props ?? {}) };

  if (component === 'hero') {
    baseProps['eyebrow'] = storeName;
    baseProps['heading'] = title;
    baseProps['subheading'] = `Curated essentials tailored for your ${storeName} storefront.`;
  } else if (component === 'rich-text') {
    baseProps['heading'] = title;
    baseProps['body'] = `Explore ${title.toLowerCase()} at ${storeName}. Customize this copy or connect live data anytime.`;
  } else if ('heading' in baseProps) {
    baseProps['heading'] = title;
  }

  const label = componentRegistry[component]?.label ?? component;
  return {
    component,
    label,
    summary: `Created "${title}" (${label}).`,
    props: baseProps,
  };
}

async function callAvailableAiJson<T>(systemPrompt: string, userPrompt: string): Promise<T | null> {
  const geminiKey = process.env['GEMINI_API_KEY']?.trim();
  if (geminiKey) {
    const configured = process.env['GEMINI_MODEL']?.trim();
    const models = [...new Set([configured, 'gemini-2.0-flash'].filter((m): m is string => Boolean(m)))];
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.5 },
            }),
            signal: AbortSignal.timeout(15_000),
          },
        );
        if (!res.ok) continue;
        const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        if (text) return JSON.parse(text) as T;
      } catch {
        continue;
      }
    }
  }

  const anthropicKey = process.env['ANTHROPIC_API_KEY']?.trim();
  if (anthropicKey) {
    const model = process.env['ANTHROPIC_MODEL']?.trim() || 'claude-sonnet-4-20250514';
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': anthropicKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1200,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { content?: { type?: string; text?: string }[] };
        const text = data.content?.find((c) => c.type === 'text')?.text ?? '';
        const match = text.match(/\{[\s\S]*\}/);
        if (match) return JSON.parse(match[0]) as T;
      }
    } catch {
      // Fall through to Ollama / deterministic fallback.
    }
  }

  const ollamaUrl = process.env['OLLAMA_URL']?.trim();
  if (ollamaUrl) {
    const model = process.env['OLLAMA_MODEL']?.trim() || 'llama3.2';
    try {
      const res = await fetch(`${ollamaUrl.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { message?: { content?: string } };
        const text = data.message?.content ?? '';
        if (text) return JSON.parse(text) as T;
      }
    } catch {
      // Fall through to deterministic fallback.
    }
  }

  return null;
}

export async function generateSectionProposal(
  prompt: string,
  storeName: string,
  pageKey: string,
): Promise<AiSectionProposal> {
  const catalogSpec = ALLOWED_COMPONENTS.map((id) => ({
    component: id,
    label: componentRegistry[id]?.label ?? id,
    exampleProps: ADDABLE[id]?.props ?? {},
  }));

  const systemPrompt = [
    `You are an e-commerce UI/UX storefront section designer for "${storeName}" (editing page "${pageKey}"), inspired by modern Inspo UI, Dribbble, and clean shadcn/Bento retail design systems.`,
    'Choose the best matching component from the catalog and generate ready-to-publish props matching its exampleProps shape.',
    'Return ONLY valid JSON with keys: {"component": string, "summary": string, "props": object}.',
    `Allowed components: ${ALLOWED_COMPONENTS.join(', ')}.`,
    `Catalog reference: ${JSON.stringify(catalogSpec)}`,
  ].join('\n');

  const parsed = await callAvailableAiJson<{ component?: string; summary?: string; props?: Record<string, unknown> }>(
    systemPrompt,
    `User request: ${prompt}`,
  );
  const component = parsed?.component && ALLOWED_COMPONENTS.includes(parsed.component) ? parsed.component : null;
  if (!component || !parsed?.props || typeof parsed.props !== 'object') {
    return fallbackProposal(prompt, storeName);
  }
  const label = componentRegistry[component]?.label ?? component;
  return {
    component,
    label,
    summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : `Created a ${label} section.`,
    props: { ...(ADDABLE[component]?.props ?? {}), ...parsed.props },
  };
}

export interface AiPageProposal {
  title: string;
  slug: string;
  sections: { id: string; component: string; props: Record<string, unknown>; slot: 'main' }[];
}

function fallbackPageProposal(prompt: string, storeName: string): AiPageProposal {
  const clean = prompt.trim().replace(/\s+/g, ' ').slice(0, 50) || 'New Page';
  const title = clean.charAt(0).toUpperCase() + clean.slice(1);
  const slug = clean
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 36) || 'custom-page';

  return {
    title,
    slug,
    sections: [
      {
        id: `ai-${slug}-hero`,
        component: 'hero',
        props: {
          eyebrow: storeName,
          heading: title,
          subheading: `Learn more about ${title.toLowerCase()} at ${storeName}.`,
          ctaLabel: 'Browse catalog',
          ctaHref: '/search?q=',
          align: 'left',
          tone: 'light',
        },
        slot: 'main',
      },
      {
        id: `ai-${slug}-features`,
        component: 'feature-strip',
        props: {
          heading: `Highlights for ${title}`,
          items: [
            { badge: '01', title: 'Verified Quality', description: `Carefully curated standards from ${storeName}.` },
            { badge: '02', title: 'Fast Fulfillment', description: 'Tracked dispatch and reliable delivery.' },
            { badge: '03', title: 'Dedicated Support', description: 'Our specialists are ready to assist.' },
            { badge: '04', title: 'Easy Returns', description: 'Hassle-free 30-day return policy.' },
          ],
        },
        slot: 'main',
      },
      {
        id: `ai-${slug}-text`,
        component: 'rich-text',
        props: {
          heading: `About ${title}`,
          body: `${storeName} is committed to transparency, reliability, and great customer experience across every order.`,
        },
        slot: 'main',
      },
    ],
  };
}

export async function generatePageProposal(prompt: string, storeName: string): Promise<AiPageProposal> {
  const pageComponents = ['hero', 'rich-text', 'feature-strip', 'stats-band', 'faq-list', 'media-spotlight', 'newsletter-box'];
  const sys = [
    `You are designing a new storefront content page for "${storeName}", inspired by modern Inspo UI, Dribbble, and clean Bento retail design systems.`,
    'Return ONLY valid JSON: {"title": string, "slug": string, "sections": [{"component": string, "props": object}]}.',
    `Use 2-4 sections from: ${pageComponents.join(', ')}.`,
    `Schema reference: ${JSON.stringify(pageComponents.map((c) => ({ component: c, exampleProps: ADDABLE[c]?.props ?? {} })))}`,
  ].join('\n');

  const parsed = await callAvailableAiJson<Partial<AiPageProposal>>(sys, `Page topic: ${prompt}`);
  if (!parsed?.title || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
    return fallbackPageProposal(prompt, storeName);
  }
  const slug = (parsed.slug || parsed.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 36) || 'custom-page';
  const sections = parsed.sections
    .filter((s) => s && pageComponents.includes(s.component) && s.props && typeof s.props === 'object')
    .map((s, idx) => ({
      id: `ai-${slug}-${idx + 1}`,
      component: s.component,
      props: { ...(ADDABLE[s.component]?.props ?? {}), ...s.props },
      slot: 'main' as const,
    }));
  if (sections.length === 0) return fallbackPageProposal(prompt, storeName);
  return { title: parsed.title.slice(0, 50), slug, sections };
}

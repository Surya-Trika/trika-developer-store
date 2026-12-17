/** Tags that can run code, load resources or change the page around the content. */
const BLOCKED = 'script|style|iframe|frame|frameset|object|embed|applet|svg|math|form|meta|base|link|template|noscript';

/**
 * Removes the dangerous parts of merchant or CMS HTML: blocked tags, event
 * handlers, and script URLs in href/src/action/formaction/xlink:href, quoted or not.
 * A coarse filter for content the store owner controls, not for shopper input.
 */
export function sanitizeHtml(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(new RegExp(`<\\s*(${BLOCKED})\\b[^>]*>[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>`, 'gi'), '')
    .replace(new RegExp(`<\\s*\\/?\\s*(${BLOCKED})\\b[^>]*>`, 'gi'), '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src|action|formaction|xlink:href)\s*=\s*(?:"\s*(?:javascript|vbscript|data(?!:image\/(?:png|jpe?g|gif|webp|avif);)):[^"]*"|'\s*(?:javascript|vbscript|data(?!:image\/(?:png|jpe?g|gif|webp|avif);)):[^']*'|(?:javascript|vbscript|data(?!:image\/(?:png|jpe?g|gif|webp|avif);)):[^\s>]*)/gi, ' $1="#"');
}

/** Links from content: same-site paths, http(s), mailto and tel only. Anything else becomes "#". */
export function safeHref(url: string | undefined): string {
  const value = (url ?? '').trim();
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return /^(https?:|mailto:|tel:)/i.test(value) ? value : '#';
}

/**
 * The external scripts CMS HTML asks for, kept only when they are https and
 * their host is allowed. sanitizeHtml strips every <script> from the markup
 * itself; the storefront loads the allowed ones separately.
 */
export function allowedScriptSources(html: string, hosts: string[] | undefined): string[] {
  const allowed = new Set((hosts ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean));
  if (!allowed.size) return [];
  const sources = new Set<string>();
  for (const match of html.matchAll(/<\s*script\b[^>]*\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) {
    const src = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    try {
      const url = new URL(src);
      if (url.protocol === 'https:' && allowed.has(url.hostname.toLowerCase())) sources.add(url.toString());
    } catch {
      // Relative or malformed: not loaded.
    }
  }
  return [...sources];
}

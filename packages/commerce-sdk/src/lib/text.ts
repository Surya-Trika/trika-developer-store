/** Named entities that show up in platform catalog text (product names, brands, categories). */
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  reg: '®',
  trade: '™',
  copy: '©',
  deg: '°',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  times: '×',
  prime: '′',
  Prime: '″',
};

/**
 * Turns HTML entities in plain-text catalog fields into characters
 * ("1&quot; Holder" → '1" Holder'). Some platforms (Kibo) store names
 * HTML-encoded; React would otherwise print the entity literally.
 * Decodes once, so "&amp;quot;" becomes "&quot;", not '"'. Unknown entities
 * are left as they are. For plain text only: never use on HTML that is
 * rendered as markup.
 */
export function decodeEntities(text: string): string;
export function decodeEntities(text: string | undefined): string | undefined;
export function decodeEntities(text: string | undefined): string | undefined {
  if (!text || !text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,31});/gi, (entity, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      // Skip invalid code points (and NUL / surrogates) rather than throw.
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : entity;
    }
    return NAMED[body] ?? entity;
  });
}

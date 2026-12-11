import type { z } from 'zod';
import type { Page, Section } from './schema';

/**
 * Checks that every section uses a registered component and that its props
 * match that component's schema. Used before a page is saved or published.
 */
export function validateSections(
  sections: Section[],
  registry: Record<string, { props: z.ZodType }>,
): string[] {
  const errors: string[] = [];
  for (const s of sections) {
    const entry = registry[s.component];
    if (!entry) {
      errors.push(`Section "${s.id}": unknown component "${s.component}"`);
      continue;
    }
    const result = entry.props.safeParse(s.props);
    if (!result.success) {
      result.error.issues.forEach((i) => errors.push(`Section "${s.id}" (${s.component}): ${i.path.join('.')} ${i.message}`));
    }
  }
  return errors;
}

export function validatePage(page: Page, registry: Record<string, { props: z.ZodType }>): string[] {
  return validateSections(page.sections, registry).map((e) => `Page "${page.id}": ${e}`);
}

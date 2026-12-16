import { TemplateSchema, type SitePurpose, type Template } from '@trika/page-schema';
import { fashionAtelier } from './lib/fashion-atelier';
import { fashionStreet } from './lib/fashion-street';
import { presetTemplates } from './lib/presets';

export { applySelection } from './lib/apply-selection';

/** Every template is parsed once at load, so a broken template fails fast. */
export const templates: Template[] = [fashionAtelier, fashionStreet, ...presetTemplates].map((t) =>
  TemplateSchema.parse(t),
);

export function getTemplate(id: string): Template | undefined {
  return templates.find((t) => t.id === id);
}

export function templatesFor(purpose: SitePurpose): Template[] {
  return templates.filter((t) => t.purposes.includes(purpose));
}

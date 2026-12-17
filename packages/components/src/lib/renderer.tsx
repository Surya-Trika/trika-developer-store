import type { Layout, Section } from '@trika/page-schema';
import { componentRegistry } from './registry';
import type { RenderContext, SectionData } from './types';

export interface ResolvedSection {
  section: Section;
  data: SectionData;
}

async function SectionView({ item, context }: { item: ResolvedSection; context: RenderContext }) {
  const def = componentRegistry[item.section.component];
  if (!def) return null;
  // Props were validated on publish; parse again so defaults are applied.
  const parsed = def.props.safeParse(item.section.props);
  if (!parsed.success) return null;
  const isContentEditable = item.data.kind === 'none';
  return (
    <div
      data-section-id={item.section.id}
      data-component={item.section.component}
      data-content-editable={isContentEditable ? '1' : '0'}
      data-section-label={def.label}
    >
      {await def.render({ props: parsed.data, data: item.data, context })}
    </div>
  );
}

export function SectionList({ items, context }: { items: ResolvedSection[]; context: RenderContext }) {
  return (
    <>
      {items.map((item) => (
        <SectionView key={item.section.id} item={item} context={context} />
      ))}
    </>
  );
}

/** Places a page's sections into its layout: full-width, sidebar or grid. */
export function PageRenderer({
  layout,
  items,
  context,
}: {
  layout: Layout;
  items: ResolvedSection[];
  context: RenderContext;
}) {
  if (layout === 'sidebar') {
    return (
      <div className="ts-layout ts-layout--sidebar">
        <div className="ts-layout__sidebar">
          <SectionList items={items.filter((i) => i.section.slot === 'sidebar')} context={context} />
        </div>
        <div className="ts-layout__main">
          <SectionList items={items.filter((i) => i.section.slot !== 'sidebar')} context={context} />
        </div>
      </div>
    );
  }
  return (
    <div className={`ts-layout ts-layout--${layout}`}>
      <SectionList items={items} context={context} />
    </div>
  );
}

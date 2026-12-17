import { z } from 'zod';
import type { Category, ContentLink, MegaMenuPromo } from '@trika/commerce-sdk';
import { defineComponent } from './types';
import { allowedScriptSources, safeHref, sanitizeHtml } from './sanitize';

/** Sections filled from the store's CMS. They render nothing when the CMS has no content for them. */

function CmsLink({ link }: { link: ContentLink }) {
  return (
    <a href={safeHref(link.url)} {...(link.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {link.label}
    </a>
  );
}

/** CMS HTML: sanitized markup, plus any https scripts from the allowed hosts (React loads each async script once). */
function CmsHtml({ html, className, scriptHosts }: { html: string; className?: string; scriptHosts?: string[] }) {
  return (
    <>
      <div className={className} dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
      {allowedScriptSources(html, scriptHosts).map((src) => <script key={src} src={src} async />)}
    </>
  );
}

export const cmsPromoBar = defineComponent({
  label: 'CMS promo bar',
  description: 'The promo bar published in the store CMS: offer text, links and call-us number.',
  props: z.object({}),
  data: ['cms-promo-bar'],
  render: ({ data }) => {
    const promo = data.kind === 'cms-promo-bar' ? data.promo : null;
    if (!promo) return null;
    const style = {
      ...(promo.backgroundColor ? { background: promo.backgroundColor } : {}),
      ...(promo.textColor ? { color: promo.textColor } : {}),
    };
    return (
      <div className="ts-cms-promo" style={style}>
        <div className="ts-cms-promo__offer">
          {promo.text && <span>{promo.text}</span>}
          {promo.links.map((l) => <CmsLink key={l.url + l.label} link={l} />)}
        </div>
        <div className="ts-cms-promo__utility">
          {promo.utilityLinks.map((l) => <CmsLink key={l.url + l.label} link={l} />)}
          {promo.phoneLabel && (promo.phoneNumber ? <a href={`tel:${promo.phoneNumber}`}>{promo.phoneLabel}</a> : <span>{promo.phoneLabel}</span>)}
        </div>
      </div>
    );
  },
});

export const cmsFooter = defineComponent({
  label: 'CMS footer',
  description: 'The footer published in the store CMS: link columns, help, social links and legal text.',
  props: z.object({}),
  data: ['cms-footer'],
  render: ({ data, context }) => {
    const footer = data.kind === 'cms-footer' ? data.footer : null;
    if (!footer) {
      return <footer className="ts-footer"><p className="ts-muted">© {context.storeName}</p></footer>;
    }
    const year = String(new Date().getFullYear());
    const { help, copyright } = footer;
    return (
      <footer className="ts-footer ts-cms-footer">
        <div className="ts-footer__cols">
          {footer.linkGroups.map((g) => (
            <div key={g.heading}>
              {g.heading && <h3>{g.heading}</h3>}
              {g.links.map((l) => <CmsLink key={l.url + l.label} link={l} />)}
            </div>
          ))}
          {help && (help.heading || help.phoneNumber) && (
            <div>
              {help.heading && <h3>{help.heading}</h3>}
              {help.phoneNumber && (
                <p>{help.callText} <a href={`tel:${help.phoneNumber.replace(/[^\d+]/g, '')}`}>{help.phoneNumber}</a></p>
              )}
              {help.hours && <p>{help.hours}</p>}
              {help.fax && <p>Fax: {help.fax}</p>}
            </div>
          )}
          {footer.socialLinks.length > 0 && (
            <div>
              {footer.socialHeading && <h3>{footer.socialHeading}</h3>}
              {footer.socialLinks.map((s) => (
                <a key={s.url} href={safeHref(s.url)} target="_blank" rel="noopener noreferrer" className="ts-cms-footer__social">
                  {s.network.charAt(0).toUpperCase() + s.network.slice(1)}
                </a>
              ))}
            </div>
          )}
        </div>
        {copyright && (
          <div className="ts-cms-footer__legal">
            {copyright.legalLinks.length > 0 && (
              <nav>{copyright.legalLinks.map((l) => <CmsLink key={l.url + l.label} link={l} />)}</nav>
            )}
            <p className="ts-muted">{(copyright.text ?? `© ${context.storeName}`).replace(/\{year\}/g, year)}</p>
            {copyright.address && <p className="ts-muted">{copyright.address}</p>}
            {copyright.trademark && <p className="ts-muted ts-cms-footer__tm">{copyright.trademark}</p>}
          </div>
        )}
      </footer>
    );
  },
});

export const cmsCategoryBanners = defineComponent({
  label: 'CMS category banners',
  description: 'Banners published in the store CMS for the category being viewed (top or bottom of the listing).',
  props: z.object({ position: z.enum(['top', 'bottom']).default('top') }),
  data: ['cms-category-banners'],
  render: ({ props, data, context }) => {
    const banners = data.kind === 'cms-category-banners' ? data.banners.filter((b) => b.position === props.position) : [];
    if (!banners.length) return null;
    return (
      <div className={`ts-cms-banners ts-cms-banners--${props.position}`}>
        {banners.map((b) =>
          b.kind === 'html' && b.html ? (
            <CmsHtml key={b.id} className="ts-cms-banner" html={b.html} scriptHosts={context.cmsScriptHosts} />
          ) : (
            <a key={b.id} className="ts-cms-banner" href={safeHref(b.linkUrl)}>
              <img src={b.imageUrl} alt={b.altText ?? ''} loading="lazy" />
            </a>
          ),
        )}
      </div>
    );
  },
});

function MegaPromo({ promo, scriptHosts }: { promo: MegaMenuPromo; scriptHosts?: string[] }) {
  if (promo.kind === 'html' && promo.html) return <CmsHtml className="ts-mega__promo" html={promo.html} scriptHosts={scriptHosts} />;
  return (
    <a className="ts-mega__promo" href={safeHref(promo.linkUrl)}>
      <img src={promo.imageUrl} alt={promo.altText ?? ''} loading="lazy" />
    </a>
  );
}

export const cmsMegaMenu = defineComponent({
  label: 'Mega menu',
  description: 'Top-level categories with dropdowns of their sub-categories and the promos published in the store CMS.',
  props: z.object({ maxCategories: z.number().int().min(1).max(12).default(8) }),
  data: ['cms-mega-menu'],
  render: ({ props, data, context }) => {
    if (data.kind !== 'cms-mega-menu') return null;
    const top = data.categories.filter((c) => !c.parentId).slice(0, props.maxCategories);
    if (!top.length) return null;
    const childrenOf = (c: Category) => data.categories.filter((x) => x.parentId === c.id);
    const promosFor = (c: Category) => {
      const keys = new Set([c.slug, c.id].map((k) => k.toLowerCase()));
      return data.promos.filter((p) => keys.has(p.categoryCode.toLowerCase()));
    };
    return (
      <nav className="ts-mega" aria-label="Categories">
        <ul className="ts-mega__bar">
          {top.map((c) => {
            const children = childrenOf(c);
            const promos = promosFor(c);
            return (
              <li key={c.id} className="ts-mega__item">
                <a href={`/c/${c.slug}`} className="ts-mega__top">{c.name}</a>
                {(children.length > 0 || promos.length > 0) && (
                  <div className="ts-mega__panel">
                    <div className="ts-mega__links">
                      <a href={`/c/${c.slug}`} className="ts-mega__all">All {c.name}</a>
                      {children.map((x) => <a key={x.id} href={`/c/${x.slug}`}>{x.name}</a>)}
                    </div>
                    {promos.map((p) => <MegaPromo key={p.id} promo={p} scriptHosts={context.cmsScriptHosts} />)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    );
  },
});

export const storeLocator = defineComponent({
  label: 'Store locator',
  description: 'A map and list of stores or dealers. Map settings come from the store CMS; locations from the store platform.',
  props: z.object({
    heading: z.string().default('Find a dealer'),
    text: z.string().optional(),
  }),
  data: ['store-locator'],
  render: ({ props, data, context }) => {
    const map = data.kind === 'store-locator' ? data.map : null;
    const locations = data.kind === 'store-locator' ? data.locations : [];
    const pageSize = map?.pageSize ?? 10;
    const pages = Math.max(1, Math.ceil(locations.length / pageSize));
    const page = Math.min(pages, Math.max(1, Number(context.searchParams['page']) || 1));
    const shown = locations.slice((page - 1) * pageSize, page * pageSize);
    const selected = locations.find((l) => l.id === context.searchParams['dealer']);
    const where = (l: { lat?: number; lng?: number; address: string }) => (l.lat != null && l.lng != null ? `${l.lat},${l.lng}` : l.address);
    const embed = map?.apiKey
      ? selected
        ? `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(map.apiKey)}&q=${encodeURIComponent(where(selected))}&zoom=${Math.max(map.zoom, 12)}`
        : `https://www.google.com/maps/embed/v1/view?key=${encodeURIComponent(map.apiKey)}&center=${map.center.lat},${map.center.lng}&zoom=${map.zoom}`
      : null;
    const href = (params: Record<string, string>) => `${context.path}?${new URLSearchParams({ ...params })}`;
    return (
      <section className="ts-section ts-locator">
        <h1 className="ts-section__heading">{props.heading}</h1>
        {props.text && <p className="ts-muted">{props.text}</p>}
        <div className="ts-locator__grid">
          <div className="ts-locator__map">
            {embed ? (
              <iframe title="Map" src={embed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
            ) : (
              <p className="ts-muted">The map appears once a Google Maps key is set in the store CMS or NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.</p>
            )}
          </div>
          <div className="ts-locator__list">
            {locations.length === 0 && <p className="ts-muted">No locations are published for this store yet.</p>}
            {shown.map((l) => (
              <article key={l.id} className={`ts-locator__item ${selected?.id === l.id ? 'is-active' : ''}`}>
                <h3><a href={href({ dealer: l.id, page: String(page) })}>{l.name}</a></h3>
                <p>{l.address}</p>
                {l.phone && <p><a href={`tel:${l.phone.replace(/[^\d+]/g, '')}`}>{l.phone}</a></p>}
                <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where(l))}`} target="_blank" rel="noopener noreferrer">
                  Directions
                </a>
              </article>
            ))}
            {pages > 1 && (
              <nav className="ts-locator__pages">
                {page > 1 && <a href={href({ page: String(page - 1) })}>← Prev</a>}
                <span>{page} / {pages}</span>
                {page < pages && <a href={href({ page: String(page + 1) })}>Next →</a>}
              </nav>
            )}
          </div>
        </div>
      </section>
    );
  },
});

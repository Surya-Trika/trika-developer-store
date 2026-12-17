import { z } from 'zod';
import { formatMoney } from '@trika/commerce-sdk';
import { PdpGallery } from './pdp-gallery';
import { defineComponent } from './types';
import { ProductCard } from './product-card';
import { sanitizeHtml } from './sanitize';

const Link = z.object({ label: z.string().min(1), href: z.string().min(1) });

function RichContent({ text, className }: { text: string; className?: string }) {
  if (/<[a-z][\s\S]*>/i.test(text)) {
    return <div className={className} dangerouslySetInnerHTML={{ __html: sanitizeHtml(text) }} />;
  }
  return (
    <div className={className}>
      {text.split('\n\n').map((para, i) => (
        <p key={i}>{para}</p>
      ))}
    </div>
  );
}

export const announcementBar = defineComponent({
  label: 'Announcement bar',
  description: 'A thin bar of text above the header.',
  props: z.object({ text: z.string().min(1) }),
  data: [],
  render: ({ props }) => <div className="ts-announcement">{props.text}</div>,
});

export const siteHeader = defineComponent({
  label: 'Site header',
  description: 'Logo, navigation, live search dropdown and cart link. Uses store categories when no links are set.',
  props: z.object({
    logo: z.string().min(1),
    logoUrl: z.string().optional(),
    links: z.array(Link).default([]),
    extraLinks: z.array(Link).default([]),
    showSearch: z.boolean().default(true),
    /** Off when a mega menu below the header shows the categories instead. */
    showNav: z.boolean().default(true),
    /** Shopper sign in / sign out in the header. Works with the store platform's accounts (Kibo, demo catalog). */
    showAccount: z.boolean().default(true),
    signInLabel: z.string().min(1).default('Sign in'),
    signOutLabel: z.string().min(1).default('Sign out'),
    greeting: z.string().default('Hi,'),
  }),
  data: ['categories'],
  render: ({ props, data, context }) => {
    const isDefaultStubLinks =
      props.links.length > 0 &&
      props.links.every((l) => ['/c/men', '/c/women', '/c/accessories'].includes(l.href));
    const liveCategories =
      data.kind === 'categories'
        ? data.categories
            .filter((c) => !c.parentId)
            .slice(0, 6)
            .map((c) => ({ label: c.name, href: `/c/${c.slug}` }))
        : [];
    const baseLinks =
      liveCategories.length > 0 && (props.links.length === 0 || isDefaultStubLinks)
        ? liveCategories
        : props.links;
    const seenHrefs = new Set(baseLinks.map((l) => l.href));
    const links = [...baseLinks, ...props.extraLinks.filter((l) => !seenHrefs.has(l.href))];
    const homeParams = new URLSearchParams();
    if (context.storeId) homeParams.set('store', context.storeId);
    if (context.preview) homeParams.set('preview', 'draft');
    if (context.searchParams['embed'] === '1') homeParams.set('embed', '1');
    const homeQs = homeParams.toString();
    const homeHref = homeQs ? `/?${homeQs}` : '/';

    return (
      <header className="ts-header">
        <a className="ts-header__logo" href={homeHref}>
          {props.logoUrl && <img src={props.logoUrl} alt={props.logo} className="ts-header__logo-img" />}
          <span>{props.logo}</span>
        </a>
        <nav className="ts-header__nav">
          {props.showNav && links.map((l) => (
            <a key={l.href} href={l.href}>{l.label}</a>
          ))}
        </nav>
        <div className="ts-header__tools">
          {props.showSearch && (
            <form action="/search" className="ts-search">
              <input name="q" type="search" placeholder="Search" aria-label="Search products" />
            </form>
          )}
          {props.showAccount && (context.shopperName ? (
            <div className="ts-header__account-group">
              <a href="/account" className="ts-header__account" data-shopper-account="1">
                {props.greeting ? `${props.greeting} ` : ''}{context.shopperName}
              </a>
              {/* A plain form, so signing out works without JavaScript too. */}
              <form action="/api/account/sign-out" method="post" className="ts-header__signout">
                <input type="hidden" name="next" value={context.path || '/'} />
                <button type="submit">{props.signOutLabel}</button>
              </form>
            </div>
          ) : (
            <a href="/account" className="ts-header__account" data-shopper-signin="1">{props.signInLabel}</a>
          ))}
          <a href="/cart" className="ts-header__cart">Cart</a>
        </div>
      </header>
    );
  },
});

export const hero = defineComponent({
  label: 'Hero banner',
  description: 'Large heading with an optional call to action.',
  props: z.object({
    eyebrow: z.string().optional(),
    heading: z.string().min(1),
    subheading: z.string().optional(),
    imageUrl: z.string().optional(),
    ctaLabel: z.string().optional(),
    ctaHref: z.string().optional(),
    align: z.enum(['left', 'center']).default('left'),
    tone: z.enum(['primary', 'accent', 'light']).default('primary'),
  }),
  data: [],
  render: ({ props }) => (
    <section className={`ts-hero ts-hero--${props.tone} ts-hero--${props.align}`}>
      <img className="ts-hero__bg" src={props.imageUrl?.trim() || '/images/default-hero.svg'} alt="" aria-hidden="true" />
      <div className="ts-hero__scrim" aria-hidden="true" />
      <div className="ts-hero__inner">
        {props.eyebrow && <p className="ts-hero__eyebrow">{props.eyebrow}</p>}
        <h1 className="ts-hero__heading">{props.heading}</h1>
        {props.subheading && <p className="ts-hero__sub">{props.subheading}</p>}
        {props.ctaLabel && props.ctaHref && (
          <a className="ts-button" href={props.ctaHref}>{props.ctaLabel}</a>
        )}
      </div>
    </section>
  ),
});

export const categoryTiles = defineComponent({
  label: 'Category tiles',
  description: 'A row of tiles linking to top-level categories.',
  props: z.object({ heading: z.string().optional() }),
  data: ['categories'],
  render: ({ props, data }) => {
    const cats = data.kind === 'categories' ? data.categories.filter((c) => !c.parentId) : [];
    return (
      <section className="ts-section">
        {props.heading && <h2 className="ts-section__heading">{props.heading}</h2>}
        <div className="ts-tiles">
          {cats.map((c) => (
            <a key={c.id} className="ts-tile" href={`/c/${c.slug}`}>{c.name}</a>
          ))}
        </div>
      </section>
    );
  },
});

export const productGrid = defineComponent({
  label: 'Product grid',
  description: 'Products from a collection, category or search term (supports grid or horizontal slider).',
  props: z.object({
    heading: z.string().optional(),
    columns: z.number().int().min(2).max(4).default(4),
    layout: z.enum(['grid', 'slider']).default('grid'),
    ctaLabel: z.string().optional(),
    ctaHref: z.string().optional(),
  }),
  data: ['collection', 'category', 'search'],
  render: ({ props, data, context }) => {
    const items = data.kind === 'products' ? data.list.items : [];
    const isSlider = props.layout === 'slider';
    return (
      <section className="ts-section">
        <div className="ts-section__head">
          {props.heading && <h2 className="ts-section__heading">{props.heading}</h2>}
          <div className="ts-section__tools">
            {isSlider && items.length > 0 && (
              <div className="ts-slider-nav">
                <button type="button" className="ts-slider-btn" data-slider-prev="1" aria-label="Previous products">‹</button>
                <button type="button" className="ts-slider-btn" data-slider-next="1" aria-label="Next products">›</button>
              </div>
            )}
            {props.ctaLabel && props.ctaHref && <a className="ts-link" href={props.ctaHref}>{props.ctaLabel}</a>}
          </div>
        </div>
        {items.length === 0 ? (
          <p className="ts-muted">No products to show yet.</p>
        ) : (
          <div className={isSlider ? 'ts-slider' : 'ts-grid'} style={{ ['--cols' as string]: props.columns }}>
            {items.map((p) => <ProductCard key={p.id} product={p} labels={context.labels} />)}
          </div>
        )}
      </section>
    );
  },
});

export const promoBanner = defineComponent({
  label: 'Promo banner',
  description: 'A highlighted strip for a campaign or offer.',
  props: z.object({
    heading: z.string().min(1),
    text: z.string().optional(),
    ctaLabel: z.string().optional(),
    ctaHref: z.string().optional(),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-promo">
      <div>
        <h2 className="ts-promo__heading">{props.heading}</h2>
        {props.text && <p>{props.text}</p>}
      </div>
      {props.ctaLabel && props.ctaHref && <a className="ts-button ts-button--light" href={props.ctaHref}>{props.ctaLabel}</a>}
    </section>
  ),
});

export const richText = defineComponent({
  label: 'Text block',
  description: 'A heading and paragraphs of plain text.',
  props: z.object({ heading: z.string().optional(), body: z.string().min(1) }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section ts-text">
      {props.heading && <h2 className="ts-section__heading">{props.heading}</h2>}
      <RichContent text={props.body} />
    </section>
  ),
});

const SORT_LABELS: Record<string, string> = {
  relevance: 'Relevance',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
  'name-asc': 'Name',
  newest: 'Newest',
};

export const productListing = defineComponent({
  label: 'Product listing',
  description: 'The products for the category or search in the URL, with sorting and paging.',
  props: z.object({ showSort: z.boolean().default(true), columns: z.number().int().min(2).max(4).default(3) }),
  data: ['route-category'],
  render: ({ props, data, context }) => {
    if (data.kind !== 'products') {
      return (
        <section className="ts-section">
          <div className="ts-section__head">
            <h1 className="ts-section__heading">{context.searchParams['categoryName'] ?? 'Products'}</h1>
          </div>
          <p className="ts-muted">Unable to load products for this listing right now.</p>
        </section>
      );
    }
    const { list, query } = data;
    const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
    const title = query.text ? `Results for "${query.text}"` : (context.searchParams['categoryName'] ?? 'Products');
    const withParam = (key: string, value: string) => {
      const params = new URLSearchParams(
        Object.entries(context.searchParams).filter(([k, v]) => v !== undefined && k !== 'categoryName') as [string, string][],
      );
      params.set(key, value);
      if (key !== 'page') params.delete('page');
      return `${context.path}?${params}`;
    };
    return (
      <section className="ts-section">
        <div className="ts-section__head">
          <h1 className="ts-section__heading">{title}</h1>
          <span className="ts-muted">{list.total} products</span>
        </div>
        {props.showSort && (
          <div className="ts-sort">
            {Object.entries(SORT_LABELS).map(([value, label]) => (
              <a key={value} href={withParam('sort', value)} className={(query.sort ?? 'relevance') === value ? 'is-active' : ''}>
                {label}
              </a>
            ))}
          </div>
        )}
        {list.items.length === 0 ? (
          <p className="ts-muted">No products found.</p>
        ) : (
          <div className="ts-grid" style={{ ['--cols' as string]: props.columns }}>
            {list.items.map((p) => <ProductCard key={p.id} product={p} labels={context.labels} />)}
          </div>
        )}
        {pages > 1 && (() => {
          const cur = list.page;
          const nums = new Set<number>([1, pages]);
          for (let i = Math.max(1, cur - 1); i <= Math.min(pages, cur + 1); i++) nums.add(i);
          const sorted = [...nums].sort((a, b) => a - b);
          return (
            <nav className="ts-pager" aria-label="Pagination">
              {cur > 1 && <a href={withParam('page', String(cur - 1))}>← Prev</a>}
              {sorted.map((n, idx) => (
                <span key={n} className="ts-pager__item">
                  {idx > 0 && n - sorted[idx - 1]! > 1 && <span className="ts-pager__dots">…</span>}
                  <a href={withParam('page', String(n))} className={n === cur ? 'is-active' : ''}>{n}</a>
                </span>
              ))}
              {cur < pages && <a href={withParam('page', String(cur + 1))}>Next →</a>}
            </nav>
          );
        })()}
      </section>
    );
  },
});

export const facetFilters = defineComponent({
  label: 'Filters',
  description: 'Facet filters for the listing in the URL. Place in the sidebar.',
  props: z.object({ heading: z.string().default('Filter') }),
  data: ['route-category'],
  render: ({ props, data, context }) => {
    if (data.kind !== 'products') return null;
    const active = data.query.filters ?? {};
    return (
      <aside className="ts-facets">
        <h2 className="ts-facets__heading">{props.heading}</h2>
        {data.list.facets.map((f, fi) => (
          <div key={`${f.key}-${fi}`} className="ts-facet">
            <h3>{f.label}</h3>
            <div className="ts-facet__values">
              {f.values.slice(0, 40).map((v, i) => {
                const on = active[f.key]?.includes(v.value);
                const params = new URLSearchParams();
                Object.entries(context.searchParams).forEach(([k, val]) => {
                  if (val !== undefined && k !== 'page' && k !== 'categoryName' && !k.startsWith('f.')) params.set(k, val);
                });
                if (!on) params.set(`f.${f.key}`, v.value);
                return (
                  <a key={`${v.value ?? v.label}-${i}`} href={`${context.path}?${params}`} className={on ? 'is-active' : ''}>
                    {v.label} <span className="ts-muted">({v.count})</span>
                  </a>
                );
              })}
            </div>
          </div>
        ))}
      </aside>
    );
  },
});

export const productDetail = defineComponent({
  label: 'Product details',
  description: 'Images, price and add to cart for the product in the URL.',
  props: z.object({
    addToCartLabel: z.string().default('Add to cart'),
    showDescription: z.boolean().default(true),
  }),
  data: ['route-product'],
  render: ({ props, data, context }) => {
    if (data.kind !== 'product' || !data.product) return <p className="ts-muted">Product not found.</p>;
    const p = data.product;
    const labels = context.labels;
    return (
      <section className="ts-pdp">
        <PdpGallery images={p.images} name={p.name} />
        <div className="ts-pdp__info">
          {p.brand && <p className="ts-card__brand">{p.brand}</p>}
          <h1 className="ts-pdp__name">{p.name}</h1>
          {labels?.itemNumber && <p className="ts-pdp__sku">{labels.itemNumber} {p.slug}</p>}
          {(labels?.inStock || labels?.outOfStock) && (
            <p className={`ts-pdp__stock ${p.inStock ? 'is-in' : 'is-out'}`}>{p.inStock ? labels.inStock : labels.outOfStock}</p>
          )}
          <p className="ts-price ts-price--large">
            {formatMoney(p.price)}
            {p.listPrice && <s className="ts-price__list">{formatMoney(p.listPrice)}</s>}
          </p>
          <form action="/api/cart" method="post" className="ts-pdp__buy">
            <input type="hidden" name="action" value="add" />
            <input type="hidden" name="productId" value={p.defaultVariantId} />
            <label>
              Quantity
              <input type="number" name="quantity" defaultValue={1} min={1} max={20} />
            </label>
            <button className="ts-button" type="submit" disabled={!p.inStock}>
              {p.inStock ? props.addToCartLabel : (labels?.outOfStock ?? 'Sold out')}
            </button>
          </form>
          {props.showDescription && p.description && <RichContent text={p.description} className="ts-pdp__desc" />}
        </div>
      </section>
    );
  },
});

export const cartView = defineComponent({
  label: 'Cart',
  description: "The shopper's cart lines, quantities and subtotal.",
  props: z.object({
    heading: z.string().default('Your cart'),
    emptyText: z.string().default('Your cart is empty.'),
    checkoutLabel: z.string().default('Checkout'),
  }),
  data: ['cart'],
  render: ({ props, data }) => {
    const cart = data.kind === 'cart' ? data.cart : null;
    return (
      <section className="ts-section ts-cart">
        <h1 className="ts-section__heading">{props.heading}</h1>
        {!cart || cart.lines.length === 0 ? (
          <p className="ts-muted">{props.emptyText} <a className="ts-link" href="/">Continue shopping</a></p>
        ) : (
          <>
            <ul className="ts-cart__lines">
              {cart.lines.map((l) => (
                <li key={l.id} className="ts-cart__line">
                  {l.image && <img src={l.image.url} alt={l.image.alt} />}
                  <div className="ts-cart__name">
                    <strong>{l.name}</strong>
                    <span className="ts-muted">{formatMoney(l.unitPrice)} each</span>
                  </div>
                  <form action="/api/cart" method="post" className="ts-cart__qty">
                    <input type="hidden" name="action" value="update" />
                    <input type="hidden" name="lineId" value={l.id} />
                    <input type="number" name="quantity" defaultValue={l.quantity} min={0} max={20} aria-label="Quantity" />
                    <button type="submit" className="ts-link">Update</button>
                  </form>
                  <span className="ts-cart__total">{formatMoney(l.total)}</span>
                </li>
              ))}
            </ul>
            <div className="ts-cart__summary">
              <span>Subtotal ({cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'})</span>
              <strong>{formatMoney(cart.subtotal)}</strong>
            </div>
            <a className="ts-button" href="/checkout">{props.checkoutLabel}</a>
          </>
        )}
      </section>
    );
  },
});

export const siteFooter = defineComponent({
  label: 'Site footer',
  description: 'Link columns and a note.',
  props: z.object({
    columns: z.array(z.object({ heading: z.string().min(1), links: z.array(Link) })).default([]),
    note: z.string().optional(),
  }),
  data: [],
  render: ({ props, context }) => (
    <footer className="ts-footer">
      <div className="ts-footer__cols">
        {props.columns.map((c) => (
          <div key={c.heading}>
            <h3>{c.heading}</h3>
            {c.links.map((l) => <a key={l.href + l.label} href={l.href}>{l.label}</a>)}
          </div>
        ))}
      </div>
      <p className="ts-muted">{props.note ?? `© ${context.storeName}`}</p>
    </footer>
  ),
});

export const contactDetails = defineComponent({
  label: 'Contact details',
  description: 'How to reach the store: email, phone, address and opening hours.',
  props: z.object({
    heading: z.string().default('Contact us'),
    text: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
    hours: z.string().optional(),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section ts-contact">
      <h1 className="ts-section__heading">{props.heading}</h1>
      {props.text && <p className="ts-contact__intro">{props.text}</p>}
      <dl className="ts-contact__list">
        {props.email && (<><dt>Email</dt><dd><a href={`mailto:${props.email}`}>{props.email}</a></dd></>)}
        {props.phone && (<><dt>Phone</dt><dd><a href={`tel:${props.phone.replace(/\s/g, '')}`}>{props.phone}</a></dd></>)}
        {props.address && (<><dt>Address</dt><dd>{props.address}</dd></>)}
        {props.hours && (<><dt>Hours</dt><dd>{props.hours}</dd></>)}
      </dl>
    </section>
  ),
});

export const faqList = defineComponent({
  label: 'FAQ',
  description: 'Questions and answers that open on click.',
  props: z.object({
    heading: z.string().default('Frequently asked questions'),
    items: z.array(z.object({ question: z.string().min(1), answer: z.string().min(1) })).default([]),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section ts-faq">
      <h1 className="ts-section__heading">{props.heading}</h1>
      {props.items.map((item) => (
        <details key={item.question} className="ts-faq__item">
          <summary>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </section>
  ),
});

export const bentoGrid = defineComponent({
  label: 'Bento grid',
  description: 'Asymmetric glassy showcase tiles inspired by modern bento layouts.',
  props: z.object({
    heading: z.string().default('Why shoppers love us'),
    subheading: z.string().optional(),
    items: z
      .array(
        z.object({
          title: z.string().min(1),
          description: z.string().min(1),
          badge: z.string().optional(),
          href: z.string().optional(),
        }),
      )
      .default([]),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section ts-bento-wrap">
      <div className="ts-section__head">
        <h2 className="ts-section__heading">{props.heading}</h2>
        {props.subheading && <p className="ts-muted">{props.subheading}</p>}
      </div>
      <div className="ts-bento">
        {props.items.map((item, i) => {
          const Tag = item.href ? 'a' : 'div';
          return (
            <Tag
              key={item.title + i}
              {...(item.href ? { href: item.href } : {})}
              className={`ts-bento__tile ts-glass ${i === 0 ? 'ts-bento__tile--lead' : ''}`}
            >
              {item.badge && <span className="ts-pill">{item.badge}</span>}
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </Tag>
          );
        })}
      </div>
    </section>
  ),
});

export const featureStrip = defineComponent({
  label: 'Feature strip',
  description: 'Glassy value-proposition cards for shipping, warranty, and quality.',
  props: z.object({
    heading: z.string().optional(),
    items: z
      .array(z.object({ title: z.string().min(1), description: z.string().min(1), badge: z.string().optional() }))
      .default([]),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section">
      {props.heading && <h2 className="ts-section__heading">{props.heading}</h2>}
      <div className="ts-features">
        {props.items.map((item, i) => (
          <div key={item.title + i} className="ts-feature ts-glass">
            {item.badge && <span className="ts-pill">{item.badge}</span>}
            <h3>{item.title}</h3>
            <p>{item.description}</p>
          </div>
        ))}
      </div>
    </section>
  ),
});

export const testimonials = defineComponent({
  label: 'Testimonials',
  description: 'Customer reviews and ratings in glassy interactive cards.',
  props: z.object({
    heading: z.string().default('Loved by customers'),
    items: z
      .array(
        z.object({
          quote: z.string().min(1),
          author: z.string().min(1),
          role: z.string().optional(),
          rating: z.number().int().min(1).max(5).default(5),
        }),
      )
      .default([]),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section">
      <h2 className="ts-section__heading">{props.heading}</h2>
      <div className="ts-reviews">
        {props.items.map((item, i) => (
          <blockquote key={item.author + i} className="ts-review ts-glass">
            <div className="ts-review__stars" aria-label={`${item.rating} out of 5 stars`}>
              {'★'.repeat(item.rating)}{'☆'.repeat(5 - item.rating)}
            </div>
            <p className="ts-review__quote">“{item.quote}”</p>
            <footer className="ts-review__author">
              <strong>{item.author}</strong>
              {item.role && <span> · {item.role}</span>}
            </footer>
          </blockquote>
        ))}
      </div>
    </section>
  ),
});

export const statsBand = defineComponent({
  label: 'Stats band',
  description: 'Bold metric counters for social proof and store highlights.',
  props: z.object({
    heading: z.string().optional(),
    items: z.array(z.object({ value: z.string().min(1), label: z.string().min(1), note: z.string().optional() })).default([]),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section">
      {props.heading && <h2 className="ts-section__heading">{props.heading}</h2>}
      <div className="ts-stats">
        {props.items.map((s, i) => (
          <div key={s.label + i} className="ts-stat ts-glass">
            <strong className="ts-stat__val">{s.value}</strong>
            <span className="ts-stat__label">{s.label}</span>
            {s.note && <small className="ts-muted">{s.note}</small>}
          </div>
        ))}
      </div>
    </section>
  ),
});

export const newsletterBox = defineComponent({
  label: 'Newsletter signup',
  description: 'Glassy email signup card with call to action.',
  props: z.object({
    eyebrow: z.string().optional(),
    heading: z.string().default('Stay in the loop'),
    subheading: z.string().optional(),
    placeholder: z.string().default('you@example.com'),
    buttonLabel: z.string().default('Subscribe'),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section ts-newsletter ts-glass">
      <div className="ts-newsletter__copy">
        {props.eyebrow && <p className="ts-hero__eyebrow">{props.eyebrow}</p>}
        <h2>{props.heading}</h2>
        {props.subheading && <p className="ts-muted">{props.subheading}</p>}
      </div>
      <form className="ts-newsletter__form" action="#subscribed">
        <input type="email" required placeholder={props.placeholder} aria-label="Email address" />
        <button type="submit" className="ts-button">{props.buttonLabel}</button>
      </form>
    </section>
  ),
});

export const mediaSpotlight = defineComponent({
  label: 'Media spotlight',
  description: 'Split visual spotlight with image, headline, copy, and CTA.',
  props: z.object({
    eyebrow: z.string().optional(),
    heading: z.string().min(1),
    body: z.string().min(1),
    imageUrl: z.string().optional(),
    ctaLabel: z.string().optional(),
    ctaHref: z.string().optional(),
  }),
  data: [],
  render: ({ props }) => (
    <section className="ts-section ts-spotlight ts-glass">
      <div className="ts-spotlight__copy">
        {props.eyebrow && <p className="ts-hero__eyebrow">{props.eyebrow}</p>}
        <h2>{props.heading}</h2>
        <p>{props.body}</p>
        {props.ctaLabel && props.ctaHref && (
          <a href={props.ctaHref} className="ts-button">{props.ctaLabel}</a>
        )}
      </div>
      <div className="ts-spotlight__media">
        <img src={props.imageUrl?.trim() || '/images/default-spotlight.svg'} alt={props.heading} />
      </div>
    </section>
  ),
});

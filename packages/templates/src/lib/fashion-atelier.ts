import type { Template } from '@trika/page-schema';

/** Calm, editorial fashion template: serif type, light palette, sidebar filters. */
export const fashionAtelier: Template = {
  id: 'fashion-atelier',
  name: 'Atelier',
  description: 'Editorial and minimal. Large imagery, serif headings, filters in a sidebar.',
  purposes: ['fashion'],
  theme: { primary: '#1f1d1b', accent: '#b5838d', background: '#faf7f2', text: '#1f1d1b', font: 'serif', radius: 2 },
  chrome: {
    header: [
      { id: 'announce', component: 'announcement-bar', props: { text: 'Free shipping on orders over $100' }, slot: 'main' },
      { id: 'header', component: 'site-header', props: { logo: 'ATELIER', links: [], showSearch: true }, data: { source: 'categories' }, slot: 'main' },
    ],
    footer: [
      {
        id: 'footer',
        component: 'site-footer',
        props: {
          columns: [
            { heading: 'Shop', links: [{ label: 'New in', href: '/c/women' }, { label: 'Sale', href: '/search?q=' }] },
            { heading: 'Help', links: [{ label: 'Shipping', href: '/' }, { label: 'Returns', href: '/' }] },
          ],
        },
        slot: 'main',
      },
    ],
  },
  pages: [
    {
      id: 'home',
      type: 'home',
      title: 'Home',
      layout: 'full-width',
      sections: [
        {
          id: 'hero',
          component: 'hero',
          props: {
            eyebrow: 'Spring collection',
            heading: 'Made to be worn, again and again',
            subheading: 'Natural fabrics and quiet shapes for every day.',
            ctaLabel: 'Shop women',
            ctaHref: '/c/women',
            align: 'left',
            tone: 'light',
          },
          slot: 'main',
        },
        { id: 'tiles', component: 'category-tiles', props: { heading: 'Shop by category' }, data: { source: 'categories' }, slot: 'main' },
        {
          id: 'new-in',
          component: 'product-grid',
          props: { heading: 'New in', columns: 4, ctaLabel: 'View all', ctaHref: '/c/women' },
          data: { source: 'collection', value: 'new', limit: 4 },
          slot: 'main',
        },
        {
          id: 'promo',
          component: 'promo-banner',
          props: { heading: 'The sale edit', text: 'Up to 30% off selected styles.', ctaLabel: 'Shop sale', ctaHref: '/c/women' },
          slot: 'main',
        },
        {
          id: 'bestsellers',
          component: 'product-grid',
          props: { heading: 'Bestsellers', columns: 4 },
          data: { source: 'collection', value: 'bestsellers', limit: 4 },
          slot: 'main',
        },
      ],
    },
    {
      id: 'plp',
      type: 'plp',
      title: 'Category',
      layout: 'sidebar',
      sections: [
        { id: 'filters', component: 'facet-filters', props: { heading: 'Filter' }, data: { source: 'route-category', limit: 12 }, slot: 'sidebar' },
        { id: 'listing', component: 'product-listing', props: { showSort: true, columns: 3 }, data: { source: 'route-category', limit: 12 }, slot: 'main' },
      ],
    },
    {
      id: 'search',
      type: 'search',
      title: 'Search',
      layout: 'sidebar',
      sections: [
        { id: 'filters', component: 'facet-filters', props: { heading: 'Filter' }, data: { source: 'route-category', limit: 12 }, slot: 'sidebar' },
        { id: 'listing', component: 'product-listing', props: { showSort: true, columns: 3 }, data: { source: 'route-category', limit: 12 }, slot: 'main' },
      ],
    },
    {
      id: 'pdp',
      type: 'pdp',
      title: 'Product',
      layout: 'full-width',
      sections: [
        { id: 'detail', component: 'product-detail', props: { addToCartLabel: 'Add to bag', showDescription: true }, data: { source: 'route-product' }, slot: 'main' },
        { id: 'related', component: 'product-grid', props: { heading: 'You may also like', columns: 4 }, data: { source: 'collection', value: 'bestsellers', limit: 4 }, slot: 'main' },
      ],
    },
    {
      id: 'cart',
      type: 'cart',
      title: 'Cart',
      layout: 'full-width',
      sections: [{ id: 'cart', component: 'cart-view', props: { heading: 'Your bag', checkoutLabel: 'Checkout' }, data: { source: 'cart' }, slot: 'main' }],
    },
    {
      id: 'about',
      type: 'content',
      title: 'About',
      path: '/about',
      layout: 'full-width',
      sections: [
        {
          id: 'about-text',
          component: 'rich-text',
          props: { heading: 'Our story', body: 'We make clothes that last.\n\nEvery piece is cut from natural fabrics and made in small runs.' },
          slot: 'main',
        },
      ],
    },
  ],
};

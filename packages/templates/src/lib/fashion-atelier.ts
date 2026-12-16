import type { Template } from '@trika/page-schema';

/** Calm, editorial fashion template: serif type, light palette, sidebar filters. */
export const fashionAtelier: Template = {
  id: 'fashion-atelier',
  name: 'Atelier',
  description: 'Editorial and minimal. Large imagery, serif headings, filters in a sidebar.',
  purposes: ['fashion', 'electronics', 'grocery', 'b2b', 'general'],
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
            { heading: 'Help', links: [{ label: 'Contact', href: '/contact' }, { label: 'FAQ', href: '/faq' }, { label: 'About', href: '/about' }] },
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
    {
      id: 'contact',
      type: 'content',
      title: 'Contact',
      path: '/contact',
      layout: 'full-width',
      sections: [
        {
          id: 'contact-info',
          component: 'contact-details',
          props: { heading: 'Contact us', text: 'We reply within one working day.', email: 'hello@example.com', phone: '+91 80 0000 0000', hours: 'Mon to Sat, 10:00 to 19:00' },
          slot: 'main',
        },
      ],
    },
    {
      id: 'faq',
      type: 'content',
      title: 'FAQ',
      path: '/faq',
      layout: 'full-width',
      sections: [
        {
          id: 'faq-list',
          component: 'faq-list',
          props: {
            heading: 'Frequently asked questions',
            items: [
              { question: 'How long does delivery take?', answer: 'Orders ship within 2 working days.' },
              { question: 'Can I return an item?', answer: 'Yes, unworn items can be returned within 14 days.' },
              { question: 'Which payment methods do you accept?', answer: 'The payment options are shown at checkout.' },
            ],
          },
          slot: 'main',
        },
      ],
    },
  ],
};

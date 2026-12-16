import type { Template } from '@trika/page-schema';

/** Bold streetwear template: dark hero, bright accent, grid layout and no sidebar. */
export const fashionStreet: Template = {
  id: 'fashion-street',
  name: 'Street',
  description: 'Bold and high-contrast. Centered hero, bright accent colour, full-width listings.',
  purposes: ['fashion', 'electronics', 'grocery', 'b2b', 'general'],
  theme: { primary: '#111111', accent: '#e63946', background: '#ffffff', text: '#111111', font: 'sans', radius: 12 },
  chrome: {
    header: [
      {
        id: 'header',
        component: 'site-header',
        props: {
          logo: 'STREET',
          links: [
            { label: 'Men', href: '/c/men' },
            { label: 'Women', href: '/c/women' },
            { label: 'Accessories', href: '/c/accessories' },
          ],
          showSearch: true,
        },
        slot: 'main',
      },
    ],
    footer: [
      {
        id: 'footer',
        component: 'site-footer',
        props: {
          columns: [
            { heading: 'Shop', links: [{ label: 'Men', href: '/c/men' }, { label: 'Women', href: '/c/women' }] },
            { heading: 'Company', links: [{ label: 'About', href: '/about' }, { label: 'Contact', href: '/contact' }, { label: 'FAQ', href: '/faq' }] },
          ],
          note: 'Street. Built on the Trika Developer Store.',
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
            eyebrow: 'Drop 04',
            heading: 'Own the street',
            subheading: 'New jackets, sneakers and essentials. Limited runs.',
            ctaLabel: 'Shop the drop',
            ctaHref: '/c/men',
            align: 'center',
            tone: 'primary',
          },
          slot: 'main',
        },
        {
          id: 'trending',
          component: 'product-grid',
          props: { heading: 'Trending now', columns: 3 },
          data: { source: 'collection', value: 'bestsellers', limit: 6 },
          slot: 'main',
        },
        {
          id: 'promo',
          component: 'promo-banner',
          props: { heading: 'Members get early access', text: 'Sign up and shop every drop first.', ctaLabel: 'Join now', ctaHref: '/' },
          slot: 'main',
        },
        {
          id: 'accessories',
          component: 'product-grid',
          props: { heading: 'Finish the look', columns: 4, ctaLabel: 'All accessories', ctaHref: '/c/accessories' },
          data: { source: 'category', value: 'accessories', limit: 4 },
          slot: 'main',
        },
      ],
    },
    {
      id: 'plp',
      type: 'plp',
      title: 'Category',
      layout: 'full-width',
      sections: [{ id: 'listing', component: 'product-listing', props: { showSort: true, columns: 4 }, data: { source: 'route-category', limit: 12 }, slot: 'main' }],
    },
    {
      id: 'search',
      type: 'search',
      title: 'Search',
      layout: 'full-width',
      sections: [{ id: 'listing', component: 'product-listing', props: { showSort: true, columns: 4 }, data: { source: 'route-category', limit: 12 }, slot: 'main' }],
    },
    {
      id: 'pdp',
      type: 'pdp',
      title: 'Product',
      layout: 'full-width',
      sections: [
        { id: 'detail', component: 'product-detail', props: { addToCartLabel: 'Add to cart', showDescription: true }, data: { source: 'route-product' }, slot: 'main' },
        { id: 'more', component: 'product-grid', props: { heading: 'More from the drop', columns: 4 }, data: { source: 'collection', value: 'new', limit: 4 }, slot: 'main' },
      ],
    },
    {
      id: 'cart',
      type: 'cart',
      title: 'Cart',
      layout: 'full-width',
      sections: [{ id: 'cart', component: 'cart-view', props: { heading: 'Cart', checkoutLabel: 'Checkout' }, data: { source: 'cart' }, slot: 'main' }],
    },
    {
      id: 'about',
      type: 'content',
      title: 'About',
      path: '/about',
      layout: 'full-width',
      sections: [
        { id: 'about-text', component: 'rich-text', props: { heading: 'About Street', body: 'Small drops, made for everyday wear.' }, slot: 'main' },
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

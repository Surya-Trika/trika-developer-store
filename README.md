# Trika Developer Store

A storefront that renders every request from the store's saved selection (site purpose, stack, pages, template) and its published pages. VTEX and Kibo are supported first. New platforms are added as adapters.

## Run it

```bash
pnpm install
npx nx build @trika/storefront
cd apps/storefront && npx next start -p 3000
```

Open http://localhost:3000. Switch stores with `?store=<id>`:

| Store | Stack | Template |
| --- | --- | --- |
| `atelier-demo` | Mock catalog | Atelier (sidebar filters) |
| `street-demo` | Mock catalog | Street (full-width) |
| `vtex-demo` | VTEX | Street |
| `kibo-demo` | Kibo | Atelier |

For `vtex-demo` and `kibo-demo`, add the env variables named in `apps/storefront/data/stores.json` (for example `VTEX_ACCOUNT`, or `KIBO_API_HOST`, `KIBO_AUTH_HOST`, `KIBO_CLIENT_ID` and `KIBO_SHARED_SECRET`) to `apps/storefront/.env.local`.

## Structure

```
apps/storefront        Next.js app: store resolution, page store, data resolution, routes
packages/commerce-sdk  Common model, adapter interface, adapter registry      (type:sdk)
packages/adapter-*     mock, vtex, kibo                                       (type:adapter)
packages/page-schema   Zod schemas: store config, pages, sections, templates (type:schema)
packages/components    Component registry and page renderer                  (type:ui)
packages/templates     Sample templates as data                              (type:template)
```

## How a request renders

1. `proxy.ts` works out the store (`?store`, cookie or hostname) and passes it on as `x-store-id`.
2. `lib/site-store.ts` loads the latest published version of the site (`data/sites/<store>/v<n>.json`). On a store's first request, it creates version 1 from the store's template.
3. `lib/resolve.ts` matches the URL to a page the store selected, then loads each section's data through the store's adapter.
4. `PageRenderer` places the sections in the page layout (full-width, sidebar or grid).

Publishing writes a new version file, and the next request shows it. No rebuild or restart is needed. `rollback()` republishes an older version.

## Routes

`/` home · `/c/<category>` PLP · `/p/<product>` PDP · `/search?q=` search · `/cart` cart · content pages by path (e.g. `/about`)

## Layer rules

`@nx/enforce-module-boundaries` in `eslint.config.mjs` enforces these rules:

- `type:ui` may use only `type:sdk` and `type:schema`, never an adapter.
- `type:adapter` may use only `type:sdk`.
- Only the app (`type:app`) knows which platform is in use.

Run `npx nx run-many -t lint` to check.

## Add a platform

1. `npx nx g @nx/js:library packages/adapter-<name> --bundler=none --tags=type:adapter`
2. Implement `CommerceAdapter` from `@trika/commerce-sdk`.
3. Register it in `apps/storefront/lib/stores.ts`.

## Status

| Area | State |
| --- | --- |
| Mock adapter | Working end to end, including the cart |
| VTEX adapter | Catalog, Intelligent Search and the orderForm cart are written but not yet tested against a live account |
| Kibo adapter | Catalog and search are written but not yet tested. Creating a cart needs shopper auth (next phase) |
| Checkout | Not started |
| Page builder UI and setup wizard | Next phase. The page store already supports publish and rollback |

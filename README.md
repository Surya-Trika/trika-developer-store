# Trika Developer Store

A storefront that renders every request from the store's saved selection (site purpose, stack, pages, template) and its published pages. VTEX and Kibo are supported first. New platforms are added as adapters.

## Run it

```bash
pnpm install
npx nx build @trika/storefront
cd apps/storefront && npx next start -p 3000
```

Open http://localhost:3000. With no store chosen, you land on the **Studio** (`/studio`), where clients pick their bundles. To view a store, add `?store=<id>`:

| Store | Stack | Template |
| --- | --- | --- |
| `atelier-demo` | Mock catalog | Atelier (sidebar filters) |
| `street-demo` | Mock catalog | Street (full-width) |
| `vtex-demo` | VTEX | Street |
| `kibo-demo` | Kibo | Atelier |

For `vtex-demo` and `kibo-demo`, add the env variables named in `apps/storefront/data/stores.json` (for example `VTEX_ACCOUNT`, or `KIBO_API_HOST`, `KIBO_AUTH_HOST`, `KIBO_CLIENT_ID` and `KIBO_SHARED_SECRET`) to `apps/storefront/.env.local`.

## Studio: create a store with AI

Open http://localhost:3000/studio. The client picks the bundles (site purpose, platform, pages, template) and describes the brand, then clicks **Generate my store**. The AI writes the store's text and picks its colours, the first version is published, and the store opens straight away.

- **Gemini:** set `GEMINI_API_KEY` in `apps/storefront/.env.local`. A Google AI Pro subscription does not include an API key, so create one in Google AI Studio.
- **Local model:** install [Ollama](https://ollama.com), run `ollama pull llama3.2`, and choose **Local model**. No key is needed, and no data leaves the machine.
- **Auto** tries Gemini first, then the local model. If both fail, the template's own text is used, so a store is always created.

The AI only rewrites text fields and colours. The page structure and data bindings always come from the template. Every reply is validated before it is used:

- Unknown sections or fields are ignored.
- Text over its length limit falls back to the template text.
- Colours that fail the WCAG 4.5:1 contrast check fall back to the template colours.

Any fallback is listed on the result page. See `.env.example` for all settings.

## Structure

```
apps/storefront        Next.js app: store resolution, page store, data resolution, routes
packages/commerce-sdk  Common model, adapter interface, adapter registry      (type:sdk)
packages/adapter-*     mock, vtex, kibo                                       (type:adapter)
packages/page-schema   Zod schemas: store config, pages, sections, templates (type:schema)
packages/components    Component registry and page renderer                  (type:ui)
packages/templates     Sample templates as data                              (type:template)
packages/ai            Gemini and Ollama JSON providers                       (type:ai)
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
| Studio (setup wizard and AI writer) | Working, tested with fake Gemini and Ollama servers. Not yet run against the live Gemini API |
| Page builder UI | Next phase. The page store already supports publish and rollback |

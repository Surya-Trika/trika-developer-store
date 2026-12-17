# Trika Developer Store

A storefront that renders every request from the store's saved selection (site purpose, stack, pages, template) and its published pages. VTEX and Kibo are supported first. New platforms are added as adapters.

The frontend and the backend are separate. The Next.js storefront is UI only, and calls an API gateway in front of four backend services. Redis holds sessions, carts and caches, and Kafka carries events and background jobs.

## Run it

You need Node.js, pnpm and Docker (for Redis, Kafka and Postgres).

```bash
pnpm install
cp .env.example .env.local    # backend settings: database, AI keys, VTEX, Kibo, Kibo CMS, Google
pnpm infra:up                 # Redis, Kafka and Postgres in Docker
pnpm dev                      # the storefront plus all backend services, with reload on change
```

You can also run each half on its own: `pnpm dev:services` starts the gateway and the four services, and `pnpm dev:storefront` starts the storefront. `pnpm infra:down` stops them.

For a production build of the storefront, run `pnpm build`, then `pnpm start` and `pnpm start:services`.

The storefront reads only `GATEWAY_URL` (default `http://localhost:4000`) and `GATEWAY_API_KEY` from `apps/storefront/.env.local`. Every other setting goes in the root `.env.local`.

Open http://localhost:3000. With no store chosen, you land on the **Studio** (`/studio`), where clients pick their bundles. To view a store, add `?store=<id>`:

| Store | Stack | Template |
| --- | --- | --- |
| `atelier-demo` | Mock catalog | Atelier (sidebar filters) |
| `street-demo` | Mock catalog | Street (full-width) |
| `vtex-demo` | VTEX | Street |
| `kibo-demo` | Kibo | Atelier |

Demo stores are in `data/stores.json`. Stores created in the Studio are saved in `data/stores.local.json` (and in Postgres when `DATABASE_URL` is set). Git ignores that file, so pulling new code never clashes with them. Store configs from older versions are upgraded when they are read.

For `vtex-demo` and `kibo-demo`, add the env variables named in `data/stores.json` to the root `.env.local`. For example, `VTEX_ACCOUNT` for VTEX, or `KIBO_API_HOST`, `KIBO_AUTH_HOST`, `KIBO_CLIENT_ID` and `KIBO_SHARED_SECRET` for Kibo.

## Studio: create a store with AI

Open http://localhost:3000/studio. The client goes through eight steps, then clicks **Generate my store**:

1. Brand name and description
2. Site purpose: **Fashion**, **Electronics**, **Grocery**, **B2B**, or **General** — each with multiple glossy, multi-section UI templates (or let the AI Design Engine pick the best match)
3. Platform: demo catalog, VTEX or Kibo. For VTEX or Kibo the client enters their own connection settings. The connection is tested before the store is created, and the settings are saved encrypted for that store only (`data/secrets/`, ignored by git). Any field left empty uses the server's env value.
4. Pages: home, listing, product, cart and checkout are required; search, about, contact and FAQ are optional
5. Template
6. Listing layout (filters in a sidebar, or full width) and products per row
7. Checkout and payments. The demo catalog uses the built-in checkout (card, UPI, cash on delivery; no real charge) and the built-in OMS. VTEX hands the shopper to VTEX's own checkout, and orders go to the VTEX OMS. Kibo checkout comes in the next release.
8. AI writer

The connection test runs straight away, so wrong settings show on the form. The AI then writes the store's text and picks its colours in the background: the studio service queues a Kafka job, and its worker publishes the first version. The result page shows progress and refreshes by itself until the store is live. **Your stores**, at the bottom of the Studio, links to each store, its page builder and (for the built-in OMS) its orders.

### Export: the project zip

**Download** on a store gives its storefront as a standalone Next.js project (`<store>-storefront.zip`), organised by domain (catalog, cart, checkout, cms). The zip is ready to run as one container per tenant:

- `Dockerfile`: a multi-stage build to a small Next.js standalone server that runs as a non-root user and has a health check.
- `docker-compose.yml`: `docker compose up -d --build` runs it with a read-only filesystem, no extra privileges, and memory and CPU limits.
- `GET /api/health` for Docker and load balancers.
- Platform settings (`VTEX_*`, `KIBO_*`) are read when the container starts, from `.env` or `--env-file`. They are never written into the zip, and `.dockerignore` keeps `.env` files out of the image, so one image can run with any tenant's settings.

## Page builder

`/studio/<store>/edit` edits a draft of the site:

- **Sections:** add, remove and reorder them on any page, header or footer.
- **Section fields:** edit each section's fields, which are built from the component's schema and validated on save.
- **Catalog data:** choose which products a product grid shows.
- **Look:** change colours, font and corner radius.

The draft shows in the preview pane and at `?preview=draft`, never on the live store. **Publish** makes it a new version. **Restore** on any earlier version brings it back.

## Checkout and orders

`/checkout` collects contact, address and payment details and places the order through the store's adapter. The shopper then lands on `/order/<id>`. Orders in the built-in OMS are listed at `/studio/<store>/orders`. The catalog service stores them per store in Postgres, so they survive restarts, and numbers them per store (`TDS-1001`, `TDS-1002`, ...). Without `DATABASE_URL` they are kept in memory and cleared when catalog restarts. Every order placed is also published as an `order.placed` event on Kafka. Deleting a store deletes its orders.

- **Gemini:** set `GEMINI_API_KEY` in the root `.env.local`. A Google AI Pro subscription does not include an API key, so create one in Google AI Studio.
- **Claude:** set `ANTHROPIC_API_KEY` in the root `.env.local` (optional `ANTHROPIC_MODEL`).
- **Local model:** install [Ollama](https://ollama.com), run `ollama pull llama3.2`, and choose **Local model**. No key is needed, and no data leaves the machine.
- **Auto** tries Gemini first, then the local model. If both fail, the template's own text is used, so a store is always created.

The AI only rewrites text fields and colours. The page structure and data bindings always come from the template. Every reply is validated before it is used:

- Unknown sections or fields are ignored.
- Text over its length limit falls back to the template text.
- Colours that fail the WCAG 4.5:1 contrast check fall back to the template colours.

Any fallback is listed on the result page. See `.env.example` for all settings.

## Architecture

```
 browser
    │
 apps/storefront (Next.js, :3000): pages, forms, route matching. No platform, AI or data access.
    │  HTTP + x-api-key
 apps/api-gateway (:4000): /identity/* /catalog/* /cms/* /studio/*, blocks */internal/*
    │
    ├── apps/identity (:4001)  sessions, carts and shoppers (Redis); users, saved wizard choices (Postgres); Google sign-in
    ├── apps/catalog  (:4002)  commerce platforms (products, cart, orders, shopper accounts); Kibo CMS content; catalog cache (Redis)
    ├── apps/cms      (:4003)  site versions, drafts, page-builder edits, publish and rollback; live-site cache (Redis)
    └── apps/studio   (:4004)  stores, encrypted platform accounts, store creation (Kafka worker), code export
```

- **Sessions.** The browser's only cookie is `trika_sid`, a random id. The Studio user, the shopper signed in to each store (including platform tokens) and each store's cart id are kept in Redis by identity.
- **Kafka topics.** `trika.stores` carries `store.created`, `store.renamed`, `store.connected` and `store.deleted` from studio. identity keeps each user's store list, cms updates or removes site files, and catalog drops its cache. `trika.sites` carries `site.published` from cms. `trika.orders` carries `order.placed` from catalog. `trika.studio.jobs` holds the AI generation jobs.
- **Caches.** Redis holds store configs (5 minutes), live sites (10 minutes) and catalog reads (2 minutes). Each is cleared when its data changes, and platform secrets are never cached.
- **Service calls.** Services never import each other: they talk over HTTP and Kafka. Shared code is in `packages/backend-core`. When `INTERNAL_API_TOKEN` is set, a service answers only calls that carry it. When `GATEWAY_API_KEY` is set, the gateway answers only calls that carry it.
- **Postgres.** identity keeps users and saved wizard choices, studio keeps Studio-created stores, and catalog keeps built-in OMS orders. Each service creates its own tables on first use. `pnpm infra:up` runs a local Postgres (`postgres://trika:trika@localhost:5432/trika`); for Neon, use its connection string with `?sslmode=require`.
- **Without Redis or Kafka.** If `REDIS_URL` is not set, each service falls back to an in-memory store. If `KAFKA_BROKERS` is not set, events stay inside the service that sent them, so the services start but other services do not hear those events.
- **Data.** Files the services share (`data/`: store list, site versions, encrypted secrets, generation status) are in the repository root. Set `DATA_DIR` to put them on a shared volume.

## Structure

```
apps/storefront        Next.js app: UI, forms, route matching; calls the gateway   (type:app)
apps/api-gateway       Single entry point to the services                          (type:service)
apps/identity          Sessions, users, Google sign-in                             (type:service)
apps/catalog           Commerce adapters, section data, CMS content                (type:service)
apps/cms               Site versions, drafts, page builder                         (type:service)
apps/studio            Stores, secrets, store creation worker, code export         (type:service)
packages/backend-core  Service template, Redis, Kafka, Postgres, adapter registry  (type:backend)
packages/commerce-sdk  Common model, adapter interface, adapter registry      (type:sdk)
packages/adapter-*     mock, vtex, kibo                                       (type:adapter)
packages/page-schema   Zod schemas: store config, pages, sections, templates (type:schema)
packages/components    Component registry and page renderer                  (type:ui)
packages/templates     Sample templates as data                              (type:template)
packages/ai            Gemini and Ollama JSON providers                       (type:ai)
```

## How a request renders

1. `proxy.ts` works out the store (`?store`, cookie or hostname) and passes it on as `x-store-id`.
2. The storefront asks cms for the live site (`data/sites/<store>/v<n>.json`, cached in Redis). On a store's first request, cms creates version 1 from the store's template.
3. `lib/resolve.ts` matches the URL to a page the store selected. Then one call to catalog loads every section's data through the store's adapter and CMS.
4. `PageRenderer` places the sections in the page layout (full-width, sidebar or grid).

Publishing writes a new version file, and the next request shows it. No rebuild or restart is needed. `rollback()` republishes an older version.

## Tests and CI

```bash
pnpm nx run-many -t test          # unit tests: no Redis, Kafka or Postgres needed
pnpm infra:up && pnpm dev:services
pnpm nx e2e @trika/services-e2e   # end-to-end, through the gateway
```

- **Unit tests** use Node's built-in test runner (`node:test`, run with `tsx`) and sit next to the code as `*.test.ts`: shared Redis and Kafka helpers in `backend-core`, sessions in identity, and the order store in catalog. Set `TEST_DATABASE_URL` to also run the order-store tests against Postgres.
- **End-to-end tests** (`apps/services-e2e`) call the gateway the way the storefront does. They cover sessions, products, cart and checkout, per-store order numbers, and a store's whole life: create (a Kafka job), builder edit, publish, rollback, rename (a Kafka event), export, and delete with cleanup in every service. Throwaway stores are created and deleted on each run. Set `GATEWAY_URL` and `GATEWAY_API_KEY` to point them at another stack.
- **CI** (`.github/workflows/ci.yml`) runs on every pull request and push to `main`. One job runs `nx sync:check`, then lint, typecheck, unit tests and build for the projects a change affects. A second job starts Redis, Kafka and Postgres, runs the services with `INTERNAL_API_TOKEN` and `GATEWAY_API_KEY` set, and runs the end-to-end suite.

## Routes

`/` home · `/c/<category>` PLP · `/p/<product>` PDP · `/search?q=` search · `/cart` cart · content pages by path (e.g. `/about`)

## Layer rules

`@nx/enforce-module-boundaries` in `eslint.config.mjs` enforces these rules:

- `type:ui` may use only `type:sdk` and `type:schema`, never an adapter.
- `type:adapter` may use only `type:sdk`.
- The storefront (`type:app`) may use only `type:sdk`, `type:schema`, `type:ui` and `type:template`. Platforms, AI and data are reached through the gateway.
- Services (`type:service`) may use the shared backend code (`type:backend`) and the libraries, never another service.

Run `pnpm nx run-many -t lint` to check.

## Add a platform

1. `npx nx g @nx/js:library packages/adapter-<name> --bundler=none --tags=type:adapter`
2. Implement `CommerceAdapter` from `@trika/commerce-sdk`.
3. Register it in `packages/backend-core/src/lib/adapters.ts`.

## Status

| Area | State |
| --- | --- |
| Mock adapter | Working end to end, including the cart |
| VTEX adapter | Catalog, categories and Intelligent Search tested against the live `trika` account. Template collections (new, bestsellers, sale) map to Intelligent Search sorts. The orderForm cart is written; hosted checkout not yet tested end to end |
| Kibo adapter | Catalog and search are written but not yet tested. Creating a cart needs shopper auth (next phase) |
| Checkout | Built-in checkout and orders work on the demo catalog, with orders stored in Postgres. VTEX hands off to its hosted checkout. Kibo checkout comes next |
| Studio (setup wizard and AI writer) | Working. The AI was tested with fake Gemini and Ollama servers, not yet with the live Gemini API. VTEX and Kibo connection tests run live when a store is created |
| Page builder | Working: draft, preview, publish and restore |
| Backend services | Gateway, identity, catalog, cms and studio, with Redis and Kafka. Storefront pages, cart, checkout, Studio sign-in, store creation, builder edits, publish, download and delete tested end to end. Postgres, Google sign-in and live VTEX or Kibo accounts not yet tested through the services |

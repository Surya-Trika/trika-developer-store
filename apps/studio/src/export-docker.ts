import type JSZip from 'jszip';
import type { StoreConfig } from '@trika/page-schema';

/**
 * Makes an exported storefront container-ready: one image per tenant, built
 * from the zip with `docker build`, configured only at run time.
 *
 * - The image never contains platform credentials: .dockerignore keeps every
 *   .env file out of the build context, and they are passed with --env-file
 *   (or compose's env_file) when the container starts.
 * - Next.js standalone output keeps the image small (no full node_modules).
 * - The container runs as the non-root `node` user, works on a read-only
 *   filesystem (only /tmp and the Next.js cache are writable) and reports
 *   its health on /api/health.
 */

/** Node 22 LTS: supported by Next.js 16, and matches the exported @types/node. */
const NODE_IMAGE = 'node:22-alpine';

export function addDockerFiles(root: JSZip, store: StoreConfig): void {
  const image = `${store.id}-storefront`;

  root.file(
    'Dockerfile',
    `# syntax=docker/dockerfile:1
# ${store.name} storefront. Build:  docker build -t ${image} .
# Platform settings are not part of the image: pass them when the container
# starts (docker run --env-file .env ..., or docker compose up).

ARG NODE_IMAGE=${NODE_IMAGE}

# 1. Dependencies (cached until package.json or the lockfile changes; the npm
#    download cache is shared between builds, so even a first build is quick)
FROM \${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN --mount=type=cache,target=/root/.npm \\
    if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; \\
    else npm install --no-audit --no-fund; fi

# 2. Build (Next.js standalone output: only the files the server needs)
FROM \${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The Next.js build cache is kept between builds of this store, so a rebuild
# after a page-builder publish only recompiles what changed.
RUN --mount=type=cache,target=/app/.next/cache,id=next-${store.id} \\
    npm run build && mkdir -p public

# 3. Runtime: non-root, no build tools, no source
FROM \${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \\
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
`,
  );

  root.file(
    '.dockerignore',
    `# Keep secrets and local build output out of the image.
.env
.env.*
!.env.example
node_modules
.next
out
.git
Dockerfile
.dockerignore
docker-compose.yml
`,
  );

  root.file(
    'docker-compose.yml',
    `# One container for this storefront:  docker compose up -d --build
# Settings come from .env (copy .env.example). Change the port with PORT=8080.
services:
  storefront:
    build: .
    image: ${image}:latest
    env_file:
      - path: .env
        required: false
    ports:
      - "\${PORT:-3000}:3000"
    restart: unless-stopped
    # Hardening: read-only filesystem, no extra privileges, bounded resources.
    read_only: true
    tmpfs:
      - /tmp
      - /app/.next/cache:uid=1000,gid=1000
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    mem_limit: 512m
    cpus: 0.5
`,
  );

  root.file(
    'src/app/api/health/route.ts',
    `import { NextResponse } from 'next/server';
import { storeConfig } from '@/shared/config/store.config';

// Liveness for Docker and load balancers. It does not call the commerce
// platform, so a platform outage does not restart the container.
export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({ ok: true, store: storeConfig.id, uptime: Math.round(process.uptime()) });
}
`,
  );
}

/** next.config.ts: standalone output only for the Docker build, so \`npm start\` keeps working. */
export const NEXT_CONFIG = `import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The Dockerfile sets NEXT_OUTPUT=standalone for a small, self-contained server.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
};

export default nextConfig;
`;

/** The README section on running the storefront in Docker. */
export function dockerReadme(store: StoreConfig): string {
  const image = `${store.id}-storefront`;
  return `## Run in Docker

The project builds into one container image. Platform settings are passed when the
container starts, never built into the image.

\`\`\`bash
cp .env.example .env          # fill in the platform settings
docker compose up -d --build  # http://localhost:3000
\`\`\`

Or with plain Docker:

\`\`\`bash
docker build -t ${image} .
docker run -d --name ${image} -p 3000:3000 --env-file .env --restart unless-stopped ${image}
\`\`\`

- **Health:** \`GET /api/health\` returns \`{ "ok": true }\`. The image's HEALTHCHECK uses it.
- **Port:** the server listens on 3000 inside the container; \`PORT=8080 docker compose up -d\` publishes it on 8080.
- **Security:** the container runs as a non-root user on a read-only filesystem, and \`.dockerignore\` keeps \`.env\` files out of the image.
- **Size:** Next.js standalone output; the image holds only the built server, not \`node_modules\` or the source.
`;
}

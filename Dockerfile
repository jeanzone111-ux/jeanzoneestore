# syntax=docker/dockerfile:1

FROM node:22-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Stage 1: Install dependencies cleanly
FROM base AS deps
COPY package.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

# Stage 2: Build Next.js standalone bundle for VPS (never used by Vercel/Workers)
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SITE_URL=https://www.totvogue.pk
ARG NEXT_PUBLIC_BRAND_NAME=TotVogue.pk
ARG NEXT_PUBLIC_TWITTER_HANDLE=@totvogue_pk
ARG NEXT_PUBLIC_ADMIN_EMAIL
ARG NEXT_PUBLIC_META_PIXEL_ID
ARG R2_PUBLIC_BASE=https://img.totvogue.pk
ARG R2_UPLOAD_ENABLED=true
ARG NEXT_PUBLIC_MEDIA_PUBLIC_BASE=
ARG NEXT_PUBLIC_SUPABASE_PROXY_URL=
ARG BUILD_COMMIT_SHA=local

ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_BRAND_NAME=$NEXT_PUBLIC_BRAND_NAME
ENV NEXT_PUBLIC_TWITTER_HANDLE=$NEXT_PUBLIC_TWITTER_HANDLE
ENV NEXT_PUBLIC_ADMIN_EMAIL=$NEXT_PUBLIC_ADMIN_EMAIL
ENV NEXT_PUBLIC_META_PIXEL_ID=$NEXT_PUBLIC_META_PIXEL_ID
ENV R2_PUBLIC_BASE=$R2_PUBLIC_BASE
ENV R2_UPLOAD_ENABLED=$R2_UPLOAD_ENABLED
ENV NEXT_PUBLIC_MEDIA_PUBLIC_BASE=$NEXT_PUBLIC_MEDIA_PUBLIC_BASE
ENV NEXT_PUBLIC_SUPABASE_PROXY_URL=$NEXT_PUBLIC_SUPABASE_PROXY_URL
ENV BUILD_COMMIT_SHA=$BUILD_COMMIT_SHA
ENV NEXT_OUTPUT_STANDALONE=true
ENV SKIP_CLOUDFLARE_PURGE=true

# Skip live prebuild setup checks that don't apply or run setup check cleanly
RUN npm run check:setup && npm run build

# Stage 3: Minimal production runtime
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_OUTPUT_STANDALONE=true
ENV SKIP_CLOUDFLARE_PURGE=true
ENV NODE_OPTIONS="--max-old-space-size=1024"

ARG BUILD_COMMIT_SHA=local
ENV BUILD_COMMIT_SHA=$BUILD_COMMIT_SHA

RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]

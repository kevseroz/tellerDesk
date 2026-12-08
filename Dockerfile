# Three stages: two build (the API and the web UI, in parallel), the last one only runs.
# The final image has no TypeScript, no test tools and no source code.

# ---------- Stage 1: build the API ----------
FROM node:22-alpine AS build
WORKDIR /app

# Dependencies first: this layer is cached and only rebuilt when package*.json changes,
# not on every code change.
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---------- Stage 2: build the web UI ----------
# Its own stage and its own dependencies (React, Vite ...): none of them reach the final image,
# only the built files do.
FROM node:22-alpine AS web-build
WORKDIR /web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web ./
RUN npm run build

# ---------- Stage 3: runtime ----------
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Production dependencies only (no TypeScript, Vitest, ESLint ...).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# From the build stage: only the compiled JavaScript. And the API docs served at /docs.
COPY --from=build /app/dist ./dist
COPY docs/openapi.yaml ./docs/openapi.yaml

# The built web UI (HTML, JS, CSS). The API serves it on the same port (src/web-app.ts).
COPY --from=web-build /web/dist ./public
ENV WEB_DIR=/app/public

# Do not run as root: if the app were ever attacked, the attacker is not root
# in the container. The "node" user comes with the official image.
USER node

EXPOSE 3000

# Docker marks the container "unhealthy" if /health stops answering
# (for example when the database is down). wget is part of Alpine.
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null http://localhost:3000/health || exit 1

# Bring the database schema up to date, then start the API.
# "exec" replaces the shell with node, so node is the main process and gets Docker's
# stop signal (SIGTERM) directly, to shut down gracefully (src/server.ts).
# Without it, depending on the shell, the shell could stay the main process and not
# pass the signal on: Docker would wait 10 seconds and then kill node.
CMD ["sh", "-c", "node dist/db/migrate.js latest && exec node dist/server.js"]

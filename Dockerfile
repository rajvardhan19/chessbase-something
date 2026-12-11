FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
RUN npm ci
COPY packages/contracts packages/contracts
COPY apps/web apps/web
COPY services/openings services/openings
COPY data/openings data/openings
COPY scripts/import-openings-relate.mjs scripts/import-openings-relate.mjs
RUN npm run openings:import:relate
RUN npm run build

FROM node:22-bookworm-slim AS import-deps
WORKDIR /deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --workspaces=false

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 OPENING_GRAPH_BACKEND=relate RELATE_DATABASE_PATH=/app/data/relate/openings
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=import-deps --chown=node:node /deps/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
# Immutable, verified Relate store, built for this catalog revision.
COPY --from=build --chown=node:node /app/.runtime/relate/openings ./data/relate/openings
# Keep the Aura importer available for the optional existing backend.
COPY --chown=node:node scripts/import-openings.mjs ./scripts/import-openings.mjs
COPY --chown=node:node services/openings/model.mjs services/openings/neo4j.mjs ./services/openings/
COPY --chown=node:node data/openings/complete.json ./data/openings/complete.json
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

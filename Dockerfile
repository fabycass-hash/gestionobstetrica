FROM node:24-bookworm-slim AS build
WORKDIR /srv/app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY index.html logo.svg tsconfig.json vite.config.ts ./
COPY public public
COPY src src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /srv/app
ENV NODE_ENV=production DATA_DIR=/data BACKUP_DIR=/backups PORT=4310
COPY --from=build /srv/app/node_modules node_modules
COPY --from=build /srv/app/dist dist
COPY package.json ./
COPY src/lib/calculators.ts src/lib/scales.ts src/lib/records.mjs src/lib/
COPY src-tauri/src/license.pub src-tauri/src/
COPY web/server.mjs web/store.mjs web/
RUN mkdir -p /data /backups && chown node:node /data /backups
USER node
EXPOSE 4310
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4310/api/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","web/server.mjs"]

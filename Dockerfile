FROM node:24-bookworm-slim AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --include=dev
COPY src ./src
COPY tsconfig.json ./
RUN npm run build \
    && sed 's@"file:./dev.db"@env("SCTN_DATABASE_URL")@' prisma/schema.prisma > prisma/schema.vm.prisma \
    && grep -q 'env("SCTN_DATABASE_URL")' prisma/schema.vm.prisma \
    && npm prune --omit=dev

FROM base
ENV NODE_ENV=production PORT=3000 SCTN_DATABASE_URL=file:/data/sctn.db
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY docker-entrypoint.sh /usr/local/bin/sctn-entrypoint
RUN install -d -o node -g node /data /data/uploads \
    && ln -s /data/uploads /app/uploads \
    && sed -i 's/\r$//' /usr/local/bin/sctn-entrypoint
USER node
EXPOSE 3000
ENTRYPOINT ["sh", "/usr/local/bin/sctn-entrypoint"]
CMD ["node", "dist/index.js"]

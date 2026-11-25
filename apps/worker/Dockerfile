FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches/ patches/
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
COPY packages/simulation/package.json packages/simulation/
RUN corepack pnpm --filter @hermes/worker... install --prod --frozen-lockfile

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=dependencies /app /app
COPY apps/worker/src apps/worker/src
COPY packages/shared/src packages/shared/src
COPY packages/simulation/src packages/simulation/src
USER node
EXPOSE 8789
CMD ["node", "--experimental-strip-types", "apps/worker/src/main.ts"]

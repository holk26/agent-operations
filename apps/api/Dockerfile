FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --config.minimum-release-age=0 || pnpm install --config.minimum-release-age=0
RUN pnpm --config.minimum-release-age=0 --filter @ao/api build || true
EXPOSE 3000
CMD ["pnpm", "--filter", "@ao/api", "start"]

RUN chown -R node:node /repo
USER node

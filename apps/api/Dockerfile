FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile || pnpm install
RUN pnpm --filter @ao/api build || true
EXPOSE 3000
CMD ["pnpm", "--filter", "@ao/api", "start"]

RUN chown -R node:node /repo
USER node

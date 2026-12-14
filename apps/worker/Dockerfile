FROM node:22-alpine
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile || pnpm install
CMD ["pnpm", "--filter", "@ao/worker", "start"]

RUN chown -R node:node /repo
USER node

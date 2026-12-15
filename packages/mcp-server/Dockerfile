FROM node:22-alpine
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --config.minimum-release-age=0 || pnpm install --config.minimum-release-age=0
EXPOSE 3100
CMD ["pnpm", "--filter", "@ao/mcp-server", "start"]

RUN chown -R node:node /repo
USER node

FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY app-modules/projects/collaboration/server.mjs ./server.mjs

USER node
EXPOSE 1234
CMD ["node", "server.mjs"]

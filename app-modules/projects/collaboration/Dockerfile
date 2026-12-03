FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY app-modules/projects/collaboration/*.mjs ./app-modules/projects/collaboration/
COPY resources/js/types/canvas.ts ./resources/js/types/canvas.ts

USER node
EXPOSE 1234
CMD ["node", "app-modules/projects/collaboration/server.mjs"]

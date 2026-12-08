FROM node:24.23.0-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24.23.0-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4004
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json .cdsrc.json server.js ./
COPY --chown=node:node app ./app
COPY --chown=node:node db ./db
COPY --chown=node:node srv ./srv
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 4004
CMD ["node", "node_modules/@sap/cds/bin/serve.js"]

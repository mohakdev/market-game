FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY rules/package.json rules/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=2567
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY rules/package.json rules/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --ignore-scripts --workspace=server --workspace=rules --workspace=shared
COPY shared/src shared/src
COPY rules/src rules/src
COPY server/src server/src
COPY --from=build /app/client/dist client/dist
USER node
EXPOSE 2567
CMD ["node", "server/src/main.ts"]

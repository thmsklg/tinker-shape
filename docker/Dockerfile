# Build from the repository root: docker build -f docker/Dockerfile -t ghcr.io/thmsklg/knubbel .
# What is built is the same for every kind of processor, so it is built only once.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
COPY scripts/licences.sh ./scripts/
ARG VERSION=
RUN npm run build && sh scripts/licences.sh licences && mkdir data

# Nothing may RUN from here on: release.yml also builds this for processors it cannot run.
FROM node:26-alpine
WORKDIR /app
# Fixed in here. What can be set from outside is in compose.yaml.
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DATA_DIR=/data
COPY --from=build /app/dist ./dist
COPY --from=build /app/licences ./licences
COPY --from=build --chown=node:node /app/data /data
COPY LICENSE docker/serve.mjs docker/server.mjs docker/login.mjs ./
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "server.mjs"]

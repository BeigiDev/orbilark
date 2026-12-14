FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_ATLAS_URL
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3210
RUN mkdir data && chown node:node data
COPY translation translation
ARG LOCAL_TRANSLATION=false
RUN if [ "$LOCAL_TRANSLATION" = true ]; then \
  apt-get update && apt-get install -y --no-install-recommends python3-venv ca-certificates libgomp1 && \
  python3 -m venv /opt/translation && /opt/translation/bin/pip install --no-cache-dir -r translation/requirements.txt && \
  rm -rf /var/lib/apt/lists/*; fi
ENV TRANSLATION_PYTHON=/opt/translation/bin/python
COPY --chown=node:node --from=build /app/node_modules node_modules
COPY --chown=node:node --from=build /app/dist dist
COPY --chown=node:node package.json ./
COPY --chown=node:node server server
COPY --chown=node:node shared shared
USER node
EXPOSE 3210
CMD ["node", "--use-env-proxy", "server/index.ts"]

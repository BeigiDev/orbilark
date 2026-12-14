FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_JOBS_URL
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV ATLAS_HOST=0.0.0.0 ATLAS_PYTHON=/opt/atlas/bin/python ATLAS_ENCODER_DIR=/opt/models
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv ca-certificates libgomp1 && rm -rf /var/lib/apt/lists/*
COPY encoder ./encoder
COPY requirements-files.txt ./
RUN python3 -m venv /opt/atlas && /opt/atlas/bin/pip install --no-cache-dir -r encoder/requirements.txt -r requirements-files.txt && /opt/atlas/bin/python encoder/setup.py
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
COPY package.json ./
RUN mkdir data && chown node:node data
USER node
EXPOSE 3211
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:3211/api/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","--use-env-proxy","server/index.ts"]

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY index.mjs persistence.mjs ./
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 1234
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:1234/healthz || exit 1
CMD ["node", "index.mjs"]

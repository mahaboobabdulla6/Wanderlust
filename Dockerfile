FROM node:24-trixie-slim AS builder

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev

FROM node:24-trixie-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production

# Upgrade vulnerable operating system packages
RUN apt-get update && \
    apt-get install -y --no-install-recommends --only-upgrade \
    libc-bin libc6 libzstd1 && \
    rm -rf /var/lib/apt/lists/*

# Remove unnecessary npm packages
RUN rm -rf /usr/local/lib/node_modules/npm \
    /usr/local/bin/npm \
    /usr/local/bin/npx

COPY --from=builder --chown=node:node /app/node_modules ./node_modules

COPY --chown=node:node . .

USER node

EXPOSE 8080

CMD ["node", "app.js"]

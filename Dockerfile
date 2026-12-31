FROM node:24-trixie-slim AS builder

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder --chown=65532:65532 /app/node_modules ./node_modules

COPY --chown=65532:65532 . .

USER 65532:65532

EXPOSE 8080

CMD ["app.js"]

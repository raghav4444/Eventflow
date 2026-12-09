FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && chown node:node /app
COPY --chown=node:node package.json package-lock.json ./
USER node
RUN npm ci
COPY --chown=node:node client client
COPY --chown=node:node server server
COPY --chown=node:node shared shared
COPY --chown=node:node tsconfig.json ./
RUN npm run db:generate && npm run build
ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000
CMD ["sh", "-c", "npm run db:migrate && npm start"]

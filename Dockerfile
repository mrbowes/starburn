# Game server image for Fly.io. Only the server and the shared game rules go in; the client is on Cloudflare Pages.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --workspace server --include-workspace-root=false && npm cache clean --force
COPY shared shared
COPY server server
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server/src/index.js"]

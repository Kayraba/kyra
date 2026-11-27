# Kyra production image. Build:  docker build -t kyra .
# Run (with an online PostgreSQL such as Supabase):
#   docker run -p 3000:3000 --env-file .env.production kyra
# Run with the built-in database, kept in a volume:
#   docker run -p 3000:3000 -v kyra-data:/app/data kyra
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=3000 KYRA_DATA_DIR=/app/data/kyra-db
WORKDIR /app
COPY --from=build /app /app
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npx", "next", "start", "-p", "3000"]

# Deploy ke Helipod (atau hosting container lain). Database, Auth, dan Storage tetap di Supabase.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# NEXT_PUBLIC_* ditanam ke bundle browser saat build. Helipod memberi variabel service sebagai
# secret "build_env" (.env) yang tidak masuk layer image; salinan .env di standalone ikut dihapus.
RUN --mount=type=secret,id=build_env,target=/app/.env \
  grep -q '^NEXT_PUBLIC_SUPABASE_URL=.' .env && grep -q '^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=.' .env \
  || { echo "NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY belum diisi"; exit 1; }; \
  npm run build && rm -f .next/standalone/.env

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]

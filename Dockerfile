FROM mirror.ccs.tencentyun.com/library/node:24-bookworm-slim
WORKDIR /app
ENV NEXT_PUBLIC_BASE_PATH=/tea NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci --no-audit --no-fund --fetch-retries=2
COPY . .
RUN npm run build
ENV NODE_ENV=production ASSAMICA_DATA_DIR=/data
USER node
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0"]

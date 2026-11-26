# ==============================================================================
# 《今天学点啥》生产级多阶段容器镜像（Node 22 Alpine · 中文 UTF-8 安全单端口托管）
# ==============================================================================

FROM node:22-alpine AS builder

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

WORKDIR /app

COPY package.json package-lock.json ./
COPY 后端服务/package.json ./后端服务/package.json
COPY 前端界面/package.json ./前端界面/package.json

RUN npm ci

COPY 后端服务 ./后端服务
COPY 前端界面 ./前端界面

RUN npm run build

# ------------------------------------------------------------------------------
# 生产运行时镜像（剥离开发依赖与源码，仅保留编译产物、馆藏种子与预热基线）
# ------------------------------------------------------------------------------
FROM node:22-alpine AS runner

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    NODE_ENV=production \
    PORT=3001 \
    DATA_CACHE_DIR=/app/data

WORKDIR /app

COPY package.json package-lock.json ./
COPY 后端服务/package.json ./后端服务/package.json
COPY 前端界面/package.json ./前端界面/package.json

RUN npm ci --omit=dev --workspace=jintian-xuediansha-backend && npm cache clean --force

COPY --from=builder /app/后端服务/dist ./后端服务/dist
COPY --from=builder /app/前端界面/dist ./前端界面/dist
COPY .env.example ./
COPY LICENSE ./

RUN mkdir -p /app/data && chown -R node:node /app

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health').then(r=>r.json()).then(d=>process.exit(d&&d.ok&&d.seedsHealthy===3?0:1)).catch(()=>process.exit(1))"

CMD ["node", "后端服务/dist/服务入口.js"]

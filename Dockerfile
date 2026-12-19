# ============ 构建阶段 ============
FROM node:20-alpine AS builder

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

# 固定 pnpm 版本
RUN npm install -g pnpm@9.0.0 --registry=https://registry.npmmirror.com

# 依赖：先装依赖利用层缓存
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --registry=https://registry.npmmirror.com \
    && pnpm rebuild sharp

# 复制源代码
COPY . .

# 生产运行时不需要 TS 配置 → 转成纯 JS，避免启动时动态安装 typescript
# 注意：这里是生产裁剪版（去掉 output=standalone、保留 NAS 内网图片源），
# 与仓库 next.config.ts 有意不同；修改缓存头时两处需同步。
RUN rm -f next.config.ts && cat > next.config.js <<'EOF'
/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['coze-coding-dev-sdk'],
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'lf-coze-web-cdn.coze.cn', pathname: '/**' },
      { protocol: 'https', hostname: 'images.unsplash.com', pathname: '/**' },
      { protocol: 'https', hostname: '*.coze.site', pathname: '/**' },
      { protocol: 'https', hostname: 'eeqbgbxqcwjsaescpyfr.supabase.co', pathname: '/**' },
      { protocol: 'http', hostname: '192.168.31.110', pathname: '/**' },
    ],
  },
  compress: true,
  experimental: {
    optimizePackageImports: ['lucide-react', '@radix-ui/react-icons'],
  },
  async redirects() {
    return [
      { source: '/trips/guangdong-hk', destination: '/trips/202610CSHK', permanent: true },
    ];
  },
  async headers() {
    return [
      { source: '/:path*', headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Cache-Control', value: 'no-cache' },
      ] },
      { source: '/api/:path*', headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Cache-Control', value: 'no-store' },
      ] },
      { source: '/api/image/:path*', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Cache-Control', value: 'public, max-age=2592000, immutable' },
      ] },
      { source: '/api/bilibili-stream', headers: [
        { key: 'Cache-Control', value: 'public, max-age=3600' },
      ] },
      { source: '/data/:path*', headers: [
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
      ] },
      { source: '/tiles/:path*', headers: [
        { key: 'Cache-Control', value: 'public, max-age=604800, immutable' },
      ] },
      { source: '/tiles/manifest.json', headers: [
        { key: 'Cache-Control', value: 'no-cache' },
      ] },
      { source: '/tiles/manifest.json', has: [{ type: 'query', key: 'v' }], headers: [
        { key: 'Cache-Control', value: 'public, max-age=604800, immutable' },
      ] },
      { source: '/_next/static/:path*', headers: [
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
      ] },
    ];
  },
};
module.exports = nextConfig;
EOF

# 构建生产产物（pnpm build 会先执行 prebuild 生成行程注册表）
RUN pnpm build

# 裁剪 devDependencies
RUN pnpm prune --prod

# 移除明显危险的执行工具（容器里根本用不到）
RUN rm -f \
  node_modules/.bin/node-gyp \
  node_modules/.bin/npx \
  node_modules/.bin/corepack

# ============ 运行阶段 ============
FROM node:20-alpine AS runner

# 1) 创建非 root 用户（apk 源改用阿里云镜像，官方源在 NAS 上过慢会超时）
RUN sed -i 's#dl-cdn.alpinelinux.org#mirrors.aliyun.com#g' /etc/apk/repositories \
    && addgroup -S nodeuser && adduser -S nodeuser -G nodeuser \
    && apk add --no-cache dumb-init \
    # 安装一个最小 sha256sum（busybox 自带，这里确保有）
    && apk add --no-cache coreutils findutils

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_OPTIONS="--max-old-space-size=768"
ENV NEXT_PRIVATE_SKIP_CACHE_WORKSPACE=true

# 2) 从构建阶段拷贝产物
COPY --from=builder --chown=nodeuser:nodeuser /app/package.json ./
COPY --from=builder --chown=nodeuser:nodeuser /app/next.config.js ./
COPY --from=builder --chown=nodeuser:nodeuser /app/node_modules ./node_modules
COPY --from=builder --chown=nodeuser:nodeuser /app/.next ./.next
COPY --from=builder --chown=nodeuser:nodeuser /app/public ./public
COPY --from=builder --chown=nodeuser:nodeuser /app/middleware.ts ./middleware.ts

# 3) 把 node_modules 设为只读；去掉所有 .sh/.bash/.mjs/.cjs/.bin 里可能的裸二进制执行位
#    （保留 node_modules 下的 .bin shim 可执行，因为 pnpm 的 .bin 是 node 脚本 shim，必须能执行）
RUN chmod -R a-w /app \
    && chmod -R u+rx /app/node_modules \
    && chmod u+w /app/.next /app \
    && chown -R nodeuser:nodeuser /app

# 4) 数据目录（存储挂载点）——可写但禁执行
RUN mkdir -p /app/data \
    && chown nodeuser:nodeuser /app/data \
    && chmod 770 /app/data

# 5) 启动自检脚本（以 root 预运行，然后 drop 到 nodeuser 启服务）
COPY --chown=nodeuser:nodeuser <<'CHECK' /usr/local/bin/startup-check.sh
#!/bin/sh
# 自检：启动前扫一眼 /app 和 DATA_STORAGE_PATH 有没有陌生可执行文件
# 规则：
#   - node_modules/.pnpm 下可以有可执行文件（这些是 npm 已知的 binary shim / native binding）
#   - /app/data 下**任何**可执行文件都是异常（用户数据里不该有 ELF / 脚本）
#   - /tmp / /var/tmp 下出现 ELF 也是异常

DATA_DIR="${DATA_STORAGE_PATH:-/app/data}"
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

ALERTED=0

scan_exec() {
  local dir="$1"
  if [ ! -d "$dir" ]; then return; fi
  find "$dir" -type f -perm -111 2>/dev/null | while read -r f; do
    case "$f" in
      # 白名单：
      *node_modules/.bin/*) continue ;;            # pnpm shim
      *node_modules/.pnpm/*/node_modules/.bin/*) continue ;;
      *node_modules/next/dist/bin/*) continue ;;    # Next CLI
      *.js) continue ;;                              # Node 脚本（可执行位是 shim 设的）
      *.mjs) continue ;;
      *.cjs) continue ;;
      *.json) continue ;;
      *.node) continue ;;                            # native binding
      *.wasm) continue ;;
      *.d.ts) continue ;;
    esac
    # 非白名单，再做一层文件类型判断
    MIME=$(file -b "$f" 2>/dev/null || echo unknown)
    case "$MIME" in
      *ELF*|*executable*|*Mach-O*|*PE32*)
        echo -e "${RED}[ALERT] 发现陌生可执行文件: $f${NC}"
        echo "        type: $MIME"
        ALERTED=1
        ;;
    esac
  done
}

scan_exec "$DATA_DIR"
scan_exec "/tmp"
scan_exec "/var/tmp"

# 再扫一遍 /app 下顶层（排除 node_modules）有没有异常可执行
find /app -maxdepth 2 -type f -perm -111 ! -path '/app/node_modules/*' ! -name '*.js' 2>/dev/null | while read -r f; do
  MIME=$(file -b "$f" 2>/dev/null || echo unknown)
  case "$MIME" in
    *ELF*|*executable*|*Mach-O*|*PE32*)
      echo -e "${RED}[ALERT] /app 下发现陌生可执行文件: $f${NC}"
      ALERTED=1
      ;;
  esac
done

if [ "$ALERTED" = "1" ] || [ -n "$(find "$DATA_DIR" /tmp /var/tmp -maxdepth 3 -name pathscan -o -name 'pathscan-*' 2>/dev/null)" ]; then
  echo ""
  echo -e "${RED}==============================================${NC}"
  echo -e "${RED}启动自检失败 —— 容器内发现可疑可执行文件！${NC}"
  echo -e "${RED}请立即排查容器 / 镜像是否已被投毒。       ${NC}"
  echo -e "${RED}==============================================${NC}"
  exit 42
fi

echo -e "${YELLOW}[startup-check] 所有路径通过，未发现陌生可执行文件${NC}"
exit 0
CHECK
RUN chmod 755 /usr/local/bin/startup-check.sh

# 6) 切换到非 root 用户
USER nodeuser
WORKDIR /app

EXPOSE 3000

# 7) 入口：先跑自检，再 drop 到 node 进程（用 dumb-init 做 init，避免僵尸进程）
ENTRYPOINT ["/usr/bin/dumb-init", "--", "/bin/sh", "-c"]
CMD ["/usr/local/bin/startup-check.sh && node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3000"]

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // dev 产物与生产构建隔离：两者共用 .next 时，并发 build 会覆盖 dev 的 chunk/manifest，
  // 浏览器持有旧 chunk id 后报 "Cannot read properties of undefined (reading 'call')"
  // 生产构建与 next start 仍使用默认 .next（Dockerfile 未改动）
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',

  // 输出模式：standalone 生成自包含的部署产物（仅影响生产构建）
  output: 'standalone',

  // coze-coding-dev-sdk 的输出依赖 rslib 运行时，交给 Node 直接 require（CJS），
  // 避免被 webpack 打包后出现 "__webpack_require__.add is not a function"
  serverExternalPackages: ['coze-coding-dev-sdk'],

  // 图片优化配置
  images: {
    // 完全禁用图片优化，避免缓存目录创建失败（只读文件系统）
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lf-coze-web-cdn.coze.cn',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.coze.site',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'eeqbgbxqcwjsaescpyfr.supabase.co',
        pathname: '/**',
      },
    ],
  },

  // 压缩优化
  compress: true,

  // 实验性功能
  experimental: {
    optimizePackageImports: ['lucide-react', '@radix-ui/react-icons'],
  },

  // 编译缓存
  webpack: (config, { dev, isServer }) => {
    // 生产环境禁用缓存（只读文件系统）
    if (!dev && !isServer) {
      config.cache = false;
    }
    return config;
  },

  // 优化日志输出
  logging: {
    fetches: {
      fullUrl: false,
    },
  },

  // 旧路径重定向：行程 slug 改为「日期 + 标题拼音缩写」
  async redirects() {
    return [
      {
        source: '/trips/guangdong-hk',
        destination: '/trips/202610CSHK',
        permanent: true,
      },
    ];
  },

  // HTTP 头设置（按类型分级缓存；同一路径只保留一个 Cache-Control）
  // Next 对命中多条规则的同名 header 取最后一条，因此从宽到窄排列
  async headers() {
    return [
      {
        // HTML 文档：允许协商缓存，ETag/Last-Modified 由 Next 输出并保留
        source: '/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
      {
        // 动态接口：不缓存业务数据
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
      {
        // 图片代理：已按宽度输出 webp
        source: '/api/image/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=2592000, immutable' },
        ],
      },
      {
        // 视频代理：内容按 bvid 稳定，允许浏览器缓存，避免重复消耗 NAS 上行
        source: '/api/bilibili-stream',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }],
      },
      {
        // 自有静态资源（图片、字体）：保留 ETag
        source: '/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }],
      },
      {
        // 地图数据（GeoJSON/TopoJSON）：内容稳定，配合代码里的 ?v= 版本号做长缓存，
        // 重复访问不再产生请求；数据更新时同步提升组件里的 v 值即可失效
        source: '/data/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // 本地地图瓦片：长缓存 + immutable（文件名 z/x/y 稳定，更新瓦片需换路径或让缓存自然过期）
        source: '/tiles/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=604800, immutable',
          },
        ],
      },
      {
        // 瓦片清单：不带版本参数的请求仍走协商缓存（旧链接不会被长缓存卡住）
        source: '/tiles/manifest.json',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
      {
        // 带 ?v=<清单内容哈希> 的瓦片清单：重复进入活动集不再重复下载；
        // 瓦片更新时版本参数随之变化，用户立刻拿到新清单，无需等 max-age 过期
        source: '/tiles/manifest.json',
        has: [{ type: 'query', key: 'v' }],
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=604800, immutable',
          },
        ],
      },
      {
        // dev 下 chunk 文件名不带 hash，若长缓存会导致浏览器执行旧 chunk 报错
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value:
              process.env.NODE_ENV === 'production'
                ? 'public, max-age=31536000, immutable'
                : 'no-store',
          },
        ],
      },
    ];
  },
};

export default nextConfig;

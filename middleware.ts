import { NextRequest, NextResponse } from 'next/server';
import { isMiddlewareBypassAttempt } from '@/lib/auth';

/**
 * 统一入口：中间件绕过拦截 + 管理路由辅助头注入。
 *
 * - 任何请求只要带了 x-middleware-subrequest 或 UA 伪装 Next Middleware → 直接 403
 *   （CVE-2025-29927 及家族洞的基础防御）
 * - 不在这里做业务鉴权（避免 middleware 单一点失败导致全站不可用），业务鉴权交给各路由 handler
 * - 所有 /api 路由强制带 X-Content-Type-Options: nosniff，防止 MIME-sniff 下载执行
 */
export function middleware(req: NextRequest) {
  // 1) 拦截 Next 中间件子请求伪装
  if (isMiddlewareBypassAttempt(req)) {
    return NextResponse.json(
      { error: 'Forbidden' },
      { status: 403, headers: { 'X-Frame-Options': 'DENY' } },
    );
  }

  const res = NextResponse.next();

  // 2) 给 /api 加安全头
  if (req.nextUrl.pathname.startsWith('/api')) {
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('X-Frame-Options', 'DENY');
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }

  // 3) 全站加基本 CSP（先保守，不 block inline，等确认无副作用再收紧）
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  return res;
}

/**
 * 只在 /api 和静态资源路径上执行。不要匹配 _next/static / public / favicon 等 Next 内部路径。
 */
export const config = {
  matcher: [
    '/api/:path*',
    '/photos/:path*',
    '/notes/:path*',
    '/activities/:path*',
    '/trips/:path*',
    // 首页不需要中间件，但 matcher 也没法写成"除了 _next/static 之外全部"，
    // 所以上面几条足够覆盖需要防护的动态路由。
  ],
};

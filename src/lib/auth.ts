/**
 * 统一鉴权工具。
 *
 * - 管理员密码从环境变量 COZE_ADMIN_PASSWORD 读取（部署时必须注入）。
 * - 禁止在源码里硬编码任何密码；生产镜像的任何依赖/脚本/静态文件都不应出现明文密码。
 * - 所有管理写操作（POST/PUT/DELETE）都应调用 checkAdminPassword，未通过返回 401。
 */

const REQUIRED_HEADER = 'x-middleware-subrequest';

/** 检查是否来自 Next 内部中间件子请求。攻击者常用构造该头绕过 middleware，需双重防御。 */
export function isMiddlewareBypassAttempt(req: Request): boolean {
  const ua = req.headers.get('user-agent') ?? '';
  // Next 内部的 subrequest UA 形如 "Next.js Middleware + Next.js Middleware Agent"
  // 正常浏览器 UA 绝不会带这个 header，所以一旦出现就拒绝。
  if (req.headers.has(REQUIRED_HEADER)) {
    return true;
  }
  if (/next.*middleware/i.test(ua) && /middleware agent/i.test(ua)) {
    return true;
  }
  return false;
}

/** 获取管理员密码。生产环境必须注入 COZE_ADMIN_PASSWORD。
 *  每次调用都直接读 process.env，绕开 Next.js build 时的静态内联。 */
export function getAdminPassword(): string {
  const pwd = process.env.COZE_ADMIN_PASSWORD;
  if (!pwd) {
    throw new Error('COZE_ADMIN_PASSWORD is not set — admin routes disabled');
  }
  return pwd;
}

/**
 * 从请求里读取并校验管理员密码。
 * - formData 场景（multipart / x-www-form-urlencoded）：调用方自行解析后传入 password 值
 * - JSON body 场景：调用方自行解析后传入 password 值
 * - querystring 场景（GET）：调用方传 searchParams.get('password')
 *
 * 本函数只做"值比较"，不涉及 body 解析。
 */
export function checkAdminPassword(
  provided: string | null | undefined,
): { ok: true } | { ok: false; status: number; message: string } {
  if (!provided) {
    return { ok: false, status: 401, message: 'Missing admin password' };
  }
  let expected: string;
  try {
    expected = getAdminPassword();
  } catch (e) {
    return { ok: false, status: 500, message: 'Server auth not configured' };
  }
  // constant-time-ish 比较，防时序攻击（Node 17+ crypto.subtle.timingSafeEqual 需要 Buffer 等长）
  if (provided.length !== expected.length) {
    return { ok: false, status: 401, message: 'Invalid admin password' };
  }
  let diff = 0;
  for (let i = 0; i < provided.length; i++) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  if (diff !== 0) {
    return { ok: false, status: 401, message: 'Invalid admin password' };
  }
  return { ok: true };
}

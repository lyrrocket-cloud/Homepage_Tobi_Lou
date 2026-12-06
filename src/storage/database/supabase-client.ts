import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Supabase 客户端单例缓存
let supabaseClient: SupabaseClient | null = null;
// service_role 客户端只允许在服务端使用，绝不能进入客户端 bundle
let supabaseServiceClient: SupabaseClient | null = null;

/**
 * 延迟读取环境变量 —— 每次调用都直接访问 process.env，
 * 避免 Next.js build 时把变量值静态内联。
 *
 * （Next 14+ 只对 NEXT_PUBLIC_* 做 client-side 内联，但 build 阶段
 * 没有这些值时还是会把 undefined 编译进去；runtime 读是唯一可靠的方式。）
 */
function getEnv(name: string): string | undefined {
  return process.env[name];
}

function loadDotenvIfNeeded(): void {
  try {
    require('dotenv').config();
  } catch {
    // dotenv 不可用，忽略
  }
}

interface SupabaseCredentials {
  url: string;
  anonKey: string;
}

interface SupabaseServiceCredentials {
  url: string;
  serviceRoleKey: string;
}

function getSupabaseCredentials(): SupabaseCredentials {
  // 生产环境：env_file 注入 COZE_SUPABASE_URL / COZE_SUPABASE_ANON_KEY
  let url = getEnv('COZE_SUPABASE_URL');
  let anonKey = getEnv('COZE_SUPABASE_ANON_KEY');

  // 开发环境 fallback：dotenv.config() 读 .env.local
  if (!url || !anonKey) {
    loadDotenvIfNeeded();
    url = url ?? getEnv('COZE_SUPABASE_URL');
    anonKey = anonKey ?? getEnv('COZE_SUPABASE_ANON_KEY');
  }

  if (!url) throw new Error('COZE_SUPABASE_URL is not set');
  if (!anonKey) throw new Error('COZE_SUPABASE_ANON_KEY is not set');

  return { url, anonKey };
}

function getSupabaseServiceCredentials(): SupabaseServiceCredentials {
  let url = getEnv('COZE_SUPABASE_URL');
  let serviceRoleKey =
    getEnv('COZE_SUPABASE_SERVICE_ROLE_KEY') ?? getEnv('SUPABASE_SERVICE_ROLE_KEY');

  if (!url || !serviceRoleKey) {
    loadDotenvIfNeeded();
    url = url ?? getEnv('COZE_SUPABASE_URL');
    serviceRoleKey =
      serviceRoleKey ??
      getEnv('COZE_SUPABASE_SERVICE_ROLE_KEY') ??
      getEnv('SUPABASE_SERVICE_ROLE_KEY');
  }

  if (!url) throw new Error('COZE_SUPABASE_URL is not set');
  if (!serviceRoleKey) throw new Error('COZE_SUPABASE_SERVICE_ROLE_KEY is not set');

  return { url, serviceRoleKey };
}

function buildClientConfig(token?: string): any {
  const clientConfig: any = {
    db: { timeout: 8000 },
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (url: string | Request, options?: RequestInit) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        return fetch(url, { ...options, signal: controller.signal })
          .finally(() => clearTimeout(timeoutId));
      },
    },
  };

  if (token) clientConfig.global.headers = { Authorization: `Bearer ${token}` };
  return clientConfig;
}

function getSupabaseClient(token?: string): SupabaseClient {
  if (supabaseClient && !token) return supabaseClient;

  const { url, anonKey } = getSupabaseCredentials();
  const client = createClient(url, anonKey, buildClientConfig(token));
  if (!token) supabaseClient = client;
  return client;
}

/**
 * 仅用于服务端写操作（API Route）。service_role 会绕过 RLS，
 * 因此绝不能在任何客户端组件或公开页面中引用。
 */
function getSupabaseServiceClient(): SupabaseClient {
  if (supabaseServiceClient) return supabaseServiceClient;

  const { url, serviceRoleKey } = getSupabaseServiceCredentials();
  const client = createClient(url, serviceRoleKey, buildClientConfig());
  supabaseServiceClient = client;
  return client;
}

async function initSupabase(): Promise<void> {
  getSupabaseClient();
}

export {
  getSupabaseCredentials,
  getSupabaseServiceCredentials,
  getSupabaseClient,
  getSupabaseServiceClient,
  initSupabase,
};

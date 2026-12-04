import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Supabase 客户端单例缓存
let supabaseClient: SupabaseClient | null = null;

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

interface SupabaseCredentials {
  url: string;
  anonKey: string;
}

function getSupabaseCredentials(): SupabaseCredentials {
  // 生产环境：env_file 注入 COZE_SUPABASE_URL / COZE_SUPABASE_ANON_KEY
  let url = getEnv('COZE_SUPABASE_URL');
  let anonKey = getEnv('COZE_SUPABASE_ANON_KEY');

  // 开发环境 fallback：dotenv.config() 读 .env.local
  if (!url || !anonKey) {
    try {
      require('dotenv').config();
      url = url ?? getEnv('COZE_SUPABASE_URL');
      anonKey = anonKey ?? getEnv('COZE_SUPABASE_ANON_KEY');
    } catch {
      // dotenv 不可用，忽略
    }
  }

  if (!url) throw new Error('COZE_SUPABASE_URL is not set');
  if (!anonKey) throw new Error('COZE_SUPABASE_ANON_KEY is not set');

  return { url, anonKey };
}

function getSupabaseClient(token?: string): SupabaseClient {
  if (supabaseClient && !token) return supabaseClient;

  const { url, anonKey } = getSupabaseCredentials();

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

  const client = createClient(url, anonKey, clientConfig);
  if (!token) supabaseClient = client;
  return client;
}

async function initSupabase(): Promise<void> {
  getSupabaseClient();
}

export { getSupabaseCredentials, getSupabaseClient, initSupabase };

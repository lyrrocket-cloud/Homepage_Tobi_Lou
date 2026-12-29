/**
 * 是否偏好减少动态效果。
 * SSR 阶段（无 window）按 false 处理，客户端事件里调用可拿到真实值。
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

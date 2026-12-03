'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';

/**
 * 全局背景组件
 * 雪山背景图 + 渐变遮罩 + 光斑漂移 + 鼠标聚光，
 * 在 layout 中全局渲染，路由切换时不会重新渲染。
 *
 * CPU 优化：rAF 循环在鼠标静止 1.5s 后自动暂停，移动时恢复。
 * 避免无意义的 60fps 空转占用 CPU。
 */
export function GlobalBackground() {
  const cursorRef = useRef<HTMLDivElement>(null);

  // 鼠标聚光 —— 使用 requestAnimationFrame + 低延迟 ref 更新
  useEffect(() => {
    const el = cursorRef.current;
    if (!el) return;

    let rafId = 0;
    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let currentX = targetX;
    let currentY = targetY;
    let isRunning = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const startRaf = () => {
      if (isRunning) return;
      isRunning = true;
      tick();
    };

    const stopRaf = () => {
      isRunning = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = () => {
      if (!isRunning) return;
      // 缓动，避免光点抖动
      currentX += (targetX - currentX) * 0.12;
      currentY += (targetY - currentY) * 0.12;
      el.style.setProperty('--cx', `${currentX}px`);
      el.style.setProperty('--cy', `${currentY}px`);
      rafId = requestAnimationFrame(tick);
    };

    const onMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      // 任何移动都恢复 rAF
      if (!isRunning) startRaf();
      // 重置静止计时器
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(stopRaf, 1500);
    };

    const onLeave = () => {
      el.style.opacity = '0';
      if (idleTimer) clearTimeout(idleTimer);
      stopRaf();
    };

    const onEnter = () => {
      el.style.opacity = '1';
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(stopRaf, 1500);
    };

    // 初始化：鼠标已经在屏幕上，短暂运行 rAF 让光点平滑到中心
    startRaf();
    idleTimer = setTimeout(stopRaf, 1500);

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);

    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
      if (idleTimer) clearTimeout(idleTimer);
      stopRaf();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <Image
        src="/assets/background.webp"
        alt=""
        fill
        className="object-cover"
      />
      {/* 垂直渐变遮罩 */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/80 to-black/90" />
      {/* 水平渐变遮罩 */}
      <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-black/60" />

      {/* 氛围光斑 —— 缓慢漂移，营造舞台打光感 */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="bg-blob-a" />
        <div className="bg-blob-b" />
        <div className="bg-blob-c" />
      </div>

      {/* 鼠标聚光 */}
      <div
        ref={cursorRef}
        className="cursor-glow"
        style={{
          background:
            'radial-gradient(400px circle at var(--cx, 50%) var(--cy, 50%), rgba(206,164,114,0.09), rgba(206,164,114,0.03) 30%, transparent 60%)',
        }}
      />
    </div>
  );
}

'use client';

import { useLayoutEffect, useState, type DependencyList, type RefObject } from 'react';

// 手机端「舞台带」：导航下沿 → 标题块上沿之间能放下的最大 3:2 矩形。
// 照片 / 视频 / 活动（地图）三个视图共用同一条带，切视图时内容块不上下跳动。
// containerRef 需指向一个铺满视口的容器（量测宽度、以及带下沿到视口底的距离）。
export type MobileStage = {
  // 带上沿（视口坐标）
  top: number;
  // 带高（= 带宽 / 1.5）
  height: number;
  // 容器高：地图取景要的 clipBottom = containerHeight − top − height
  containerHeight: number;
};

// 带子与导航、标题块之间的间距
export const STAGE_GAP = 12;

export function useMobileStage(
  containerRef: RefObject<HTMLElement | null>,
  deps: DependencyList = [],
): MobileStage | null {
  const [stage, setStage] = useState<MobileStage | null>(null);

  useLayoutEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const measure = () => {
      const container = containerRef.current;
      // 切换条与标题块是同一批锚点：布局里任一处变化都要跟着重新量
      const tabs = document.querySelector<HTMLElement>('[data-trip-tabs]');
      const titleBlock = document.querySelector<HTMLElement>('[data-trip-title-block]');
      if (!mq.matches || !container || !tabs || !titleBlock) {
        setStage(null);
        return;
      }
      const rect = container.getBoundingClientRect();
      const cw = Math.round(rect.width);
      const ch = Math.round(rect.height);
      if (!cw || !ch) {
        setStage(null);
        return;
      }
      // 全部用 offset / computed style 口径：标题块有 700ms 的过渡，第一次量测往往正跑在
      // 过渡中途，用 rect 会把切换条底量成 617、导航底量成 4 这种中间值，之后 ResizeObserver
      // 只跟尺寸、锚点就再也回不来
      const header = document.querySelector<HTMLElement>('header') ?? document.querySelector<HTMLElement>('nav');
      const navBottom = header ? header.offsetHeight : 44;
      const freeTop = navBottom + STAGE_GAP;
      // 标题块上沿（视口坐标）= 视口高 − bottom 常量 − 块高；块高与过渡无关
      const varBottom = parseFloat(getComputedStyle(titleBlock).bottom) || 0;
      const freeBottom = Math.round(ch - varBottom - titleBlock.offsetHeight - STAGE_GAP);
      const freeHeight = freeBottom - freeTop;
      if (freeHeight <= 0) {
        setStage(null);
        return;
      }
      // 3:2 contain：宽高取都能放进空档的最大值，带下沿贴标题块上沿
      // （带上沿随标题块走，切换视图时位移最小）
      const width = Math.min(cw, Math.round(freeHeight * 1.5));
      const height = Math.round(width / 1.5);
      const top = freeBottom - height;
      setStage(prev =>
        prev && prev.top === top && prev.height === height && prev.containerHeight === ch
          ? prev
          : { top, height, containerHeight: ch },
      );
    };
    measure();
    // 字体加载完成后行高会变，重新量一次（ResizeObserver 只跟踪尺寸，跟踪不到纯位移）
    void document.fonts?.ready.then(measure);
    // 标题块的过渡结束（transform / bottom 变化）再兜一次底
    const titleBlockEl = document.querySelector<HTMLElement>('[data-trip-title-block]');
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.propertyName.includes('transform') || event.propertyName.includes('bottom')) measure();
    };
    titleBlockEl?.addEventListener('transitionend', onTransitionEnd as EventListener);
    const observer = new ResizeObserver(measure);
    if (containerRef.current) observer.observe(containerRef.current);
    if (titleBlockEl) observer.observe(titleBlockEl);
    const tabsEl = document.querySelector<HTMLElement>('[data-trip-tabs]');
    if (tabsEl) observer.observe(tabsEl);
    mq.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      titleBlockEl?.removeEventListener('transitionend', onTransitionEnd as EventListener);
      mq.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
    };
  }, [containerRef, ...deps]);

  return stage;
}

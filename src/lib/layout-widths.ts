/**
 * 桌面端内容宽度体系。
 *
 * 容器只在视口宽度超过上限时才居中留白，因此 < lg（1024px）的移动端 / 平板宽度完全不变。
 * 三档上限：
 * - 主内容（1440）：首页 hero / 地图区块、旅行集列表与游记详情、行程页浮层栏、活动集文字与列表、全局导航
 * - 图集网格（1536）：影像集（年份轴 + 卡片网格）、照片详情
 * - 活动集地图浮层：与主内容共用同一条内容边界，保证标题 / 右侧列表 / 压暗层 / 取景安全区四者对齐
 *
 * 游记正文另有阅读列（960）：容器可以更宽，正文行宽仍可控。
 */
export const CONTENT_MAX_WIDTH = 1440;
export const MAP_OVERLAY_MAX_WIDTH = CONTENT_MAX_WIDTH;

/** Tailwind 类名（静态字符串，供 Tailwind 扫描） */
export const CONTENT_MAX_WIDTH_CLASS = 'max-w-[1440px]';
export const GALLERY_MAX_WIDTH_CLASS = 'max-w-[1536px]';
export const READING_MAX_WIDTH_CLASS = 'lg:max-w-[960px]';

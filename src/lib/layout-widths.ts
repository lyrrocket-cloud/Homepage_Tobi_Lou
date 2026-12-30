/**
 * 桌面端内容宽度体系。
 *
 * 容器只在视口宽度超过上限时才居中留白，因此 < lg（1024px）的移动端 / 平板宽度完全不变。
 * 三档上限：
 * - 主内容（1440）：首页 hero / 地图区块、旅行集列表与游记详情、行程页浮层栏、活动集文字与列表、全局导航
 * - 图集网格（1536）：照片详情与朋友 / 家庭分类相册（非 tab 页，不参与二级切换）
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

/**
 * 内容壳体：旅行集三个二级 tab（旅程 / 照片汇总 / 活动汇总）共用的唯一宽度基准。
 * 上限 1440 + 左右 16px 内边距（与全局导航同一落点），切换 tab 时容器左边缘与宽度不变。
 */
export const CONTENT_SHELL_CLASS = `${CONTENT_MAX_WIDTH_CLASS} mx-auto px-4`;

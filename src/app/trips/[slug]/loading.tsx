// 行程页的加载边界：让点击卡片时导航立刻提交（URL 与占位一起切换），
// 不再等整页 RSC 渲染完才跳转。
// 占位用与页面/路由遮罩一致的 #0a0a0f，视觉上与既有 fade 过渡无缝衔接。
export default function TripLoading() {
  return <div className="fixed inset-0 z-10 bg-[#0a0a0f]" aria-busy="true" aria-hidden="true" />;
}

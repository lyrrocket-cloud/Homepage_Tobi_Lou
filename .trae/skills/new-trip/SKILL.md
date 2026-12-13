---
name: new-trip
description: Create a complete trip in this Next.js site with photos, Bilibili videos, GPS and tracks. Use when the user asks to 新建行程, 导入行程素材, or add a trip page.
---

# 新建行程

在 `/Users/louyiren/TRAE/Home_Tobi_Lou` 里把一批导出照片（含原片 GPS）、B 站视频、可选徒步轨迹，做成一套可上线的行程：照片页、视频页、活动页，以及 `/trips/<slug>` 路由。

## 先确认用户输入

开始写文件前，先向用户确认或索取：

| 输入 | 是否必填 | 说明 |
|------|----------|------|
| 导出照片文件夹 | 必填 | Lightroom 导出的 JPG/HEIC 等；递归扫描。导出图通常不带 GPS |
| 原片文件夹 | 强烈建议 | ARW/HEIC/DNG 原片批次目录，例如 `/Volumes/Raid0 8T/Raw Media/01 Raw Photos/<年>/<批次>`；GPS 通常在这里或 sidecar 里 |
| B 站视频链接 | 至少 1 条 | 支持 BV 链接和 b23.tv 短链；多 P 需注明 P 号 |
| 徒步轨迹 | 可选 | KML 或 GPX；有则活动页按天画金色轨迹 |
| 行程标题 | 必填 | 中文标题，用于页面和 slug |
| 所在地点 | 建议 | 例如 `Shenzhen · Hong Kong` |
| 影像集分类 | 必填 | 朋友 / 家庭 / 工作 / 个人；写入 `settings.json` 的 `category`（ID：`friend`/`family`/`work`/`personal`），影像集分类筛选会用到 |
| 起止日期 | 建议 | 不提供则按照片拍摄日期推断 Day 1 |
| 活动页排除清单 | 可选 | 指定 Day + 照片文件名，仅从地图删除点位 |
| 徒步说明 | 可选 | 里程/爬升/标题，写入 `settings.json` 的 `hikingNotes` |
| 照片目录名 | 可选 | 默认由 slug 生成；也可用语义名，如 `guangdong-hk` |

不要替用户编造 GPS、拍摄时间、轨迹、视频标题或封面。缺什么就明确列出并停下来问。**GPS 为 0 时不要直接说“没有 GPS”**：先检查导出目录、原片目录、sidecar 和 exiftool。

## 本项目的固定事实

- 行程 slug：`YYYYMM` + 标题拼音首字母大写，例如「潮汕 香港」2026-10 → `202610CSHK`。必须匹配 `[A-Za-z0-9_-]{1,64}`。
- 行程页：`/trips/<slug>`，由 `src/lib/trips-generated.ts` 自动派生（`pnpm gen:trips` 扫描 `src/content/trips/*.json`，`pnpm dev` 会自动执行）。
- 内容数据：`src/content/trips/<slug>.json`，结构见 [trips.ts](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/lib/trips.ts)。
- 运行时数据：`data/trips/<slug>/settings.json`、`gps.json`、`track-dayN.json`、`manifest.json`。
- 影像集分类：`settings.json` 的 `category`（`friend`/`family`/`work`/`personal`，可逗号分隔）；`/api/trips/albums` 会把它派生为相册分类，`/photos` 的分类筛选据此显示相册。
- 照片存储 key 相对 `data` 根目录，例如 `trips/guangdong-hk/001.webp`；照片目录可以不同于 slug，但 settings/content/gps 必须一致。
- 图片访问：`/api/image/<key>`；缩略图 `/api/image/<key>?w=400|900|1600`。
- 缩略图缓存：`data/.thumbs/<sha1(key) 前 16 位>-w<width>-q<quality>.webp`，规则在 [thumbnails.ts](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/lib/thumbnails.ts)。
- 视频流：`/api/bilibili-stream?bvid=...`，运行时通过 `x/web-interface/view` 取 cid，再请求 `x/player/playurl?qn=80&fnval=1&fourk=1`。
- 活动页点位排除：`src/components/trip-page-client.tsx` 里 `TripActivitiesView` 的 `dropByDay`；只影响活动页，不影响照片页。
- GPS 工具链：XMP sidecar → exifr 内嵌 EXIF IFD → exiftool 权威回退。exiftool 用独立版 13.x（本次验证 13.65），不要只靠 exifr。
- 徒步说明：`settings.json` 的 `hikingNotes`，按天配置 `{day,kicker,title,stats.distance,stats.ascent}`；样式与地图顶部预留见第 5 步。
- 视频页卡片：桌面 5 张/屏、手机 3 张/屏，按可用宽度等分并保持 16:9，尺寸不随条数变化（1 条与多条一致）；整组居中、单张步进、首尾循环（同照片 Day 卡），底部计数显示「当前条 / 总条数」，不横滑。
- 本地瓦片：`public/tiles/`，由 [download-trip-tiles.mjs](file:///Users/louyiren/TRAE/Home_Tobi_Lou/scripts/download-trip-tiles.mjs) 生成，已在 `.gitignore` 中忽略。**该脚本会覆盖 `public/tiles/manifest.json`**，新 slug 必须先备份/合并。
- 部署：`docker compose` 服务名 `home-tobi`，映射 `3002:3000`，`./data:/app/data`，容器只读根文件系统；`data/` 属主需为 `100:101`。

详细字段示例见 `references/data-shapes.md`。

## 执行流程

所有命令都以仓库根目录为 cwd。技能脚本在 `.trae/skills/new-trip/scripts/`。

### 0. 预检

```bash
git status --short
node -e "require.resolve('sharp'); require.resolve('exifr')"
exiftool -ver   # 期望 13.x；没有就装独立版，或设置 EXIFTOOL_PATH
```

检查目标 slug 是否已被占用：`src/content/trips/<slug>.json`、`data/trips/<slug>/`、`src/app/trips/[slug]/page.tsx` 中的 `trips` 映射。

**校验点**：slug 唯一、ASCII、长度 ≤64；用户确认标题与照片目录名；exiftool 可用。没有 exiftool 时脚本仍能跑，但 DJI DNG / iPhone DNG 的 GPS 很可能读不到。

### 1. 导入照片

```bash
node .trae/skills/new-trip/scripts/import-photos.mjs \
  --source "<导出照片绝对路径>" \
  --raw-dir "<原片批次目录>" \
  --dest "data/trips/<photo-dir>" \
  --slug "<slug>" \
  --start-date "<YYYY-MM-DD>" \
  --max-width 2560 \
  --quality 82
```

脚本会：按拍摄时间排序 → 生成 `001.webp` 序列 → 预生成 400/900/1600 三档缩略图 → 按拍摄日期分 Day → 计算 dHash 并与已有 webp 比对 → 写 `data/trips/<slug>/manifest.json`（`targetToSource` 为 target→导入源映射，通常是导出 JPG；`rawDir` 记录原片目录供 GPS 映射）。

**校验点**：
- manifest 的 `photos` 数量 = 导出照片数量。
- 每个 `target` 文件存在，`targetToSource` 无缺失；`manifest.rawDir` 指向原片目录。
- dHash 平均/最大汉明距离 ≤6；有冲突时脚本以退出码 2 停止，不要 `--force` 硬覆盖，先让用户确认对应关系。
- 缩略图生成失败只告警，不阻断；上线后首次访问会按需生成。

### 2. 提取 GPS（0 覆盖先查目录，不要直接下结论）

```bash
node .trae/skills/new-trip/scripts/extract-gps.mjs \
  --manifest "data/trips/<slug>/manifest.json" \
  --slug "<slug>" \
  --raw-dir "/Volumes/Raid0 8T/Raw Media/01 Raw Photos/<年>/<批次>" \
  --start-date "<YYYY-MM-DD>"
```

流程：
1. 同时索引导出目录与 `--raw-dir` 原片目录。
2. 先找原片/导出图的同名 XMP sidecar；用 XMP 的 `crs:RawFileName` 把导出图映射回原片；没有 sidecar 时按同名 stem 匹配。
3. 优先 XMP sidecar；其次 exifr 内嵌 EXIF IFD；exifr 失败再用 exiftool。
4. 按 `DateTimeOriginal` 分 Day，输出 `data/trips/<slug>/gps.json`，结构匹配 [trip-gps.ts](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/lib/trip-gps.ts)。

必须记住的坑：
- **Lightroom 导出的 JPG 通常不带 GPS**，真正位置在原片（ARW/HEIC/DNG）或 sidecar。只扫导出目录会误判为「全部无 GPS」；党岭实际 46/46 都有。
- exifr 加 `xmp: true` 会遮蔽部分 iPhone DNG 的 GPS IFD；脚本已故意不加。
- exifr 读不出 DJI DNG 的 GPS，必须 exiftool 回退。exiftool 用独立版 13.x（本次 13.65）。
- DJI 的 `(0,0)` 是占位值，脚本已按无效坐标剔除；`GPSStatus = Measurement Void` 会保留，但写入 `gpsStatus` 与 `stats.voidPoints`，交付时提示用户可剔除。
- 脚本默认打印同一张样片的 XMP / exifr / exiftool 读数，便于自查；可用 `--probe <file>` 指定样片，`--no-probe` 关闭。
- **0 覆盖时脚本会先打印诊断**（导出/原片目录是否存在、原片索引数量、sidecar 数量、exiftool 版本、样片各工具读数），再退出。不要直接告诉用户没有 GPS。

**校验点**：
- `stats.totalPhotos` 与照片总数一致，`gpsRatio` 合理；党岭这类应接近 46/46。
- 报告 GPS 来源分布：XMP / 内嵌 exifr / exiftool 各多少。
- 没有 GPS 的照片逐条列出且**不写入点位**；不要插值或伪造。
- `stats.voidPoints` 有值时在交付里明确「已保留，可剔除」。
- 相邻点位 >30km 会进入 `stats.outliers`，用于人工判断定位漂移。

### 3. 解析轨迹（按天自动挂载，不写死 Day）

```bash
# 先不传 --day：按轨迹首个时间 + start-date 自动推算 Day
node .trae/skills/new-trip/scripts/parse-track.mjs \
  --input "<轨迹.kml 或 .gpx>" \
  --slug "<slug>" \
  --start-date "<YYYY-MM-DD>" \
  --name "<轨迹名称>"
```

输出 `data/trips/<slug>/track-dayN.json`，为 GeoJSON `FeatureCollection`，坐标为 `[lng, lat]`。活动页 [trip-activities-map.tsx](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/components/trip-activities-map.tsx) 会按 `feature.properties.day` 自动匹配当天显示，**不要再写死 Day5**。

日期核对：
- 轨迹首尾时间与 `start-date` 不一致、跨年、或显式 `--day` 对应日期不匹配时，脚本默认以退出码 2 停止，先让用户核对。
- 确认无误后加 `--allow-mismatch` 放行，并在交付报告里写明「轨迹日期 X → Day N，已人工确认」。
- 没有轨迹时间、或既没有 `--start-date` 也没有 `--day` 时，脚本会停止，避免默认挂到 Day 1；必须先确认日期或显式 `--day`。

**校验点**：段数、点数、里程、爬升、bbox、首尾日期；`track-dayN` 的 N 与活动页 Day 切换一致。KML 的 `LineString` / `gx:Track` 与 GPX 的 `trkseg` 会保留为多个 Feature。

### 4. 解析 B 站视频

```bash
node .trae/skills/new-trip/scripts/parse-bilibili.mjs \
  --url "<B站链接1>" \
  --url "<B站链接2>" \
  --slug "<slug>"
```

脚本解析 BV 号、分 P、标题、封面，并请求 playurl 校验视频流；输出 `data/trips/<slug>/videos.json`，同时打印可粘贴的 `TRIP_VIDEOS` 片段。

把片段写入 [trip-page-client.tsx](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/components/trip-page-client.tsx) 的 `TRIP_VIDEOS`，字段为 `bvid`、`title`、`short`、`cover`。播放地址仍由 `/api/bilibili-stream?bvid=...` 运行时解析，不要把签名 URL 写进代码。

**校验点**：每条视频 `stream.ok === true`；封面 URL 可访问；多 P 视频确认 P 号。当前 stream 接口只按 bvid 取默认 cid，多 P 背景流需要扩展接口或使用 embedUrl；不要假装支持。

视频页卡片固定按一屏容量等分：桌面 5 张、手机 3 张，卡片宽度只由可用宽度决定并保持 16:9，单条视频和 5 条视频的单卡尺寸一致。轮播与照片 Day 卡同款：整组居中、高亮最前一张、左右箭头/自动播放均单张步进、首尾循环（`origin` 不取模），底部计数为「当前条 / 总条数」。验收时用 1 条和多条各看一次，并检查 375/390/414/1440 卡片尺寸一致、无横向溢出、封面加载、点击可播放。

### 5. 组装内容 JSON 与设置

```bash
node .trae/skills/new-trip/scripts/build-trip-content.mjs \
  --slug "<slug>" \
  --title "<标题>" \
  --destination "<地点>" \
  --category "<朋友/家庭/工作/个人>" \
  --photo-dir "trips/<photo-dir>" \
  --start-date "<YYYY-MM-DD>" \
  --end-date "<YYYY-MM-DD>"
```

输出 `src/content/trips/<slug>.json`，并在 `data/trips/<slug>/settings.json` 不存在、指定了 `--category`/hikingNotes 参数、或加 `--force-settings` 时写入/合并标题、地点、分类、起止日期、主封面、每日封面与徒步说明。设置读取/清洗逻辑在 [trip-settings.ts](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/lib/trip-settings.ts) 与 [trip-settings-server.ts](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/lib/trip-settings-server.ts)。

**校验点**：每天照片数之和 = manifest 总数；`projection.center` 不是 `[0,0]`；`days[].photos` 均为真实存在的 key；`settings.json` 的 `category` 已写入且属于 `friend/family/work/personal`。生成后运行 `pnpm gen:trips` 刷新自动注册表（`pnpm dev` 也会执行），首页与旅行集会自动出现新行程，影像集分类筛选也能筛到该相册。

#### 徒步说明卡片 hikingNotes

`settings.json` 按天配置：

```json
"hikingNotes": [
  {
    "day": 5,
    "kicker": "徒步",
    "title": "麦理浩径一二段精华",
    "stats": {
      "distance": { "value": "10.65", "unit": "Km" },
      "ascent": { "value": "713", "unit": "m" }
    }
  }
]
```

生成方式任选其一：
- `--hiking-notes '[{"day":5,...}]'` 或 `--hiking-notes @notes.json`
- `--hiking-notes-file notes.json`
- `--hiking-notes-from-track`：从 `track-dayN.json` 自动算里程/爬升（无海拔时爬升为 0，需人工确认）

约束：`day` 为 1-based；`kicker` ≤20 字符、`title` ≤80；`value` 必须是数字字符串；`unit` ≤8。样式已固化在 [trip-page-client.tsx](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/components/trip-page-client.tsx)：左上角、与左下标题同一 `34%` 栅格左对齐、纯文字无背景；kicker 14px 大写 tracking，标题 20-22px；里程/爬升 `tabular-nums`；文字阴影。地图顶部预留：有说明时手机 212px / 桌面 214px，无说明 96/72px。新行程要记得填，活动页只在配置的 Day 显示。

### 6. 注册路由与活动页配置

需要手动改三处：

1. [page.tsx](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/app/trips/[slug]/page.tsx)：`import <slug>Data from '@/content/trips/<slug>.json'`，并加入 `trips` 映射。
2. [notes/page.tsx](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/app/notes/page.tsx)：手动 `import` 每个行程 JSON，并用 `readTripSettings` + `applyTripSettings` 合并；新行程要加 import 和 `Promise.all` 数组项（当前已有 `202610CSHK`、`202610DL`）。
3. [trip-page-client.tsx](file:///Users/louyiren/TRAE/Home_Tobi_Lou/src/components/trip-page-client.tsx)：写入 `TRIP_VIDEOS`；按用户要求维护 `dropByDay`。

活动页点位删减机制必须保留为 `dropByDay: Record<number, Set<string>>`，key 为 Day，value 为该 Day 要隐藏的照片文件名（如 `063.webp`）。它只过滤活动页点位，照片页 `day.photos` 不动。用户给出排除清单时只改这个映射，并在验收时对比「GPS 总数 / 活动页显示数 / 排除数」。

**校验点**：`pnpm ts-check` 通过；`/trips/<slug>` 不再显示「未找到该行程」。

### 7. 本地验收

```bash
node .trae/skills/new-trip/scripts/verify-trip.mjs --slug "<slug>"
```

输出每个 Day 的照片数、GPS 点数、活动页点数、排除数、GPS 来源分布（XMP/内嵌/exiftool）、Measurement Void 数量、视频条数、轨迹段数/点数/里程/爬升、徒步说明配置、本地瓦片数量。有缺失照片、没有内容 JSON、没有点位时会以非 0 退出。

**校验点**：活动页点数 = GPS 点数 − 排除数；每个 Day 都有照片；轨迹段数与用户提供的文件一致。

### 8. 生成本地瓦片（先确认 manifest 影响范围）

现有 [download-trip-tiles.mjs](file:///Users/louyiren/TRAE/Home_Tobi_Lou/scripts/download-trip-tiles.mjs) 是**覆盖式**的：每次 `--download` 都会重写 `public/tiles/manifest.json`，只包含当前 slug 的瓦片；其他行程的 `.manifest-<slug>.json` 还在，但公开 manifest 会丢。新 slug 必须先备份，下载后合并。

```bash
# 1) 备份现有公开清单（首次运行没有就忽略）
cp public/tiles/manifest.json /tmp/tiles-manifest-before.json 2>/dev/null || true

# 2) 先估算，不下载
node scripts/download-trip-tiles.mjs --slug "<slug>" --mode cluster --radius 1 --min-zoom 8 --max-zoom 15

# 3) 确认总量/体积后下载
node scripts/download-trip-tiles.mjs --slug "<slug>" --mode cluster --radius 1 --min-zoom 8 --max-zoom 15 --download

# 4) 合并旧公开清单，避免覆盖其他行程的 manifest
node - <<'NODE'
const fs = require('fs');
const path = require('path');
const read = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const old = read('/tmp/tiles-manifest-before.json');
const cur = read('public/tiles/manifest.json');
if (!cur) process.exit(0);
const tiles = [...new Set([...(old?.tiles || []), ...(cur.tiles || [])])].sort();
let bytes = 0;
for (const key of tiles) {
  const [z, x, y] = key.split('/');
  try { bytes += fs.statSync(path.join('public/tiles', z, x, `${y}.png`)).size; } catch {}
}
fs.writeFileSync('public/tiles/manifest.json', JSON.stringify({
  generatedAt: new Date().toISOString(), total: tiles.length, bytes, tiles,
}, null, 2));
console.log(`合并完成：${tiles.length} 张，${(bytes / 1024 / 1024).toFixed(1)} MB`);
NODE
```

`public/tiles/` 不入 git；但 `public/` 会打进镜像，所以**合并完再构建镜像**。瓦片缺失时活动页会回退远端 OSM，不影响功能，但国内网络可能慢。

**校验点**：`public/tiles/manifest.json` 存在；合并后 total ≥ 运行前 total；其他行程的 Day 切换仍不空白；总瓦片数在安全阈值内（默认 20000）；不要删除 `.manifest-<other-slug>.json`。

### 9. 部署与上线验证

```bash
chown -R 100:101 data
docker compose build
docker compose up -d --force-recreate home-tobi
docker compose ps
curl -fsS http://127.0.0.1:3002/api/health
node .trae/skills/new-trip/scripts/verify-trip.mjs --slug "<slug>" --base-url http://127.0.0.1:3002
```

`data/` 只通过 volume 挂载，**改 gps/track/manifest/照片不需要重建镜像**；改 `src/content`、`TRIP_VIDEOS`、`dropByDay`、`public/tiles` 需要重新构建镜像。必须 `--force-recreate` 丢弃旧容器可写层。

用浏览器打开 `/trips/<slug>`，依次检查三个视图：
- 照片：Day 轮播、封面、每日照片数量。
- 视频：首条视频能播放/显示封面，条数与解析结果一致；桌面一屏 5 张、手机 3 张，卡片尺寸不随条数变化，计数为「当前条 / 总条数」，单张步进轮播，无横向滚动。
- 活动：点位数量与验收一致；被排除的照片不出现；当天轨迹显示金色线；有配置的 Day 显示徒步说明卡片（左上角、无背景、与标题左对齐）；Day 切换取景不被说明卡片遮挡（顶部预留 212/214）。

## 失败时怎么告知用户

| 情况 | 处理 |
|------|------|
| GPS 0 覆盖 | 先跑诊断：导出目录、`--raw-dir` 原片目录、sidecar 数量、exiftool 版本、样片三工具读数；不要直接说没有 GPS |
| 导出 JPG 无 GPS、原片有 | 用 `--raw-dir` 指向原片批次；优先用 XMP `crs:RawFileName` 映射，不要按文件名硬猜 |
| exifr 读不到 DNG GPS | 让 exiftool 回退；DJI DNG / 部分 iPhone DNG 属于这一类。不要改回 `xmp: true` |
| (0,0) 或 Measurement Void | (0,0) 当无效剔除；Measurement Void 保留并记录 `gpsStatus`，提示用户可剔除 |
| 照片没有 GPS | 列出文件名，要求补 XMP sidecar、原片或 GPX；绝不插值 |
| RAW/HEIC 无法解码 | 报告具体文件，要求导出 JPG/HEIC 或换转换工具；不要伪造 webp |
| dHash 冲突 | 停下，打印 target/source 与距离；让用户确认映射，必要时手动改名，不要默认 `--force` |
| B 站 API 失败 | 报告 bvid/URL 和错误；保留 embedUrl 兜底；不要编造标题/封面 |
| 分 P 视频流不可用 | 说明当前 `/api/bilibili-stream` 只解析默认 cid；询问是否扩展接口，或改用第一 P |
| 轨迹解析失败 | 报告格式/点数；要求 KML/GPX；不要生成假轨迹 |
| 轨迹日期/跨年不一致 | 默认停止；让用户核对后加 `--allow-mismatch`，并在报告里写明轨迹日期与 Day 归属 |
| 瓦片过多/过大 | 改用 `--mode cluster`、降低 `--max-zoom`、增大 `--radius` 前先估算 |
| 公开瓦片 manifest 被覆盖 | 下载前备份 `public/tiles/manifest.json`，下载后合并旧 tiles；不要删除其他 slug 的 `.manifest-*.json` |
| 徒步说明无效 | 检查 `day/kicker/title/stats.distance/stats.ascent`；value 必须是数字字符串，缺失时活动页不显示 |
| 构建失败 | 先跑 `pnpm ts-check`，检查内容 JSON 字段与 import 路径；不要绕过类型检查 |
| 容器不健康 | 看 `docker compose logs home-tobi`；检查 `data` 属主 100:101、端口 3002、`/app/data` 挂载 |

## 最终交付

验收通过后，向用户汇报：

- 行程页地址：`/trips/<slug>`（生产完整 URL）
- 每天照片数与 GPS/活动页点位数（含排除清单）
- GPS 来源分布：XMP / 内嵌 exifr / exiftool 各多少；Measurement Void 数量与处理建议
- 视频条数与来源链接
- 轨迹：文件名、段数、点数、里程、爬升、归属 Day；跨年/日期不一致时写明人工确认结果
- 徒步说明：配置了哪些 Day、kicker/title、里程/爬升
- 本地瓦片是否已生成、公开 manifest 是否合并、镜像是否已 `--force-recreate`
- 三视图验证结果（照片 / 视频 / 活动）

不要只说“完成了”；给出上述可核对数字。GPS 0 覆盖时先给诊断，不要直接下“没有 GPS”的结论。

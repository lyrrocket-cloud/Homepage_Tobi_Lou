# 行程数据结构与现有实现对照

本文件只记录「新建行程」技能会用到的真实字段和文件位置。示例取自 `202610CSHK`。

## 文件地图

| 文件 | 作用 |
|------|------|
| `src/content/trips/<slug>.json` | 页面渲染数据：标题、日期、每天照片、投影中心 |
| `data/trips/<slug>/settings.json` | 运行时覆盖：标题/地点/影像集分类/起止日期/主封面/每日封面/徒步说明 hikingNotes |
| `data/trips/<slug>/manifest.json` | 照片 target→导入源映射、原片目录 rawDir、dHash、Day |
| `data/trips/<slug>/gps.json` | 每天 GPS 点位、bbox、异常跳点 |
| `data/trips/<slug>/track-dayN.json` | 徒步轨迹 GeoJSON |
| `data/trips/<slug>/videos.json` | B 站解析结果（辅助文件，站点当前读 `TRIP_VIDEOS`） |
| `data/trips/<photo-dir>/*.webp` | 照片本体，key 如 `trips/guangdong-hk/001.webp` |
| `data/.thumbs/*.webp` | 400/900/1600 缩略图缓存 |
| `public/tiles/` | 本地 OSM 瓦片，不入 git |

## settings.json

```json
{
  "title": "潮汕 香港",
  "location": "Chaoshan & Hongkong",
  "category": "friend",
  "mainCover": "trips/guangdong-hk/097.webp",
  "startDate": "2026-10-02",
  "endDate": "2026-10-06",
  "covers": {
    "1": "trips/guangdong-hk/007.webp",
    "2": "trips/guangdong-hk/036.webp",
    "3": "trips/guangdong-hk/062.webp",
    "4": "trips/guangdong-hk/097.webp",
    "5": "trips/guangdong-hk/101.webp"
  },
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
}
```

清洗规则见 `src/lib/trip-settings.ts`：key 不允许 `..`、日期必须是真实 `YYYY-MM-DD`、covers 的 key 必须是数字；hikingNotes 的 `day` 1-99、`kicker` ≤20、`title` ≤80、metric value 必须是数字字符串、unit ≤8。

## manifest.json

```json
{
  "slug": "202610CSHK",
  "generatedAt": "2026-12-06T16:27:51",
  "sourceDir": "/Volumes/Raid0 8T/Photo/2026/2026-10 广东香港",
  "rawDir": "/Volumes/Raid0 8T/Raw Media/01 Raw Photos/2026/2026-10 广东香港",
  "photoDir": "trips/guangdong-hk",
  "startDate": "2026-10-02",
  "mapping": {
    "method": "manifest target→source + sequential webp; verified by dHash",
    "dhash": { "pairs": 114, "avgHamming": 0.7, "maxHamming": 5, "threshold": 6, "conflicts": 0 }
  },
  "stats": { "total": 114, "byDay": [{ "day": 1, "date": "2026-10-02", "count": 17 }] },
  "targetToSource": {
    "trips/guangdong-hk/001.webp": "/Volumes/Raid0 8T/Photo/2026/2026-10 广东香港/广东香港-001.jpg"
  },
  "photos": [
    {
      "target": "trips/guangdong-hk/001.webp",
      "name": "001.webp",
      "source": "/Volumes/Raid0 8T/Photo/2026/2026-10 广东香港/广东香港-001.jpg",
      "rawName": "广东香港-001.jpg",
      "time": "2026-10-02T10:21:27",
      "timeSource": "exif",
      "date": "2026-10-02",
      "day": 1,
      "width": 2560,
      "height": 1707,
      "size": 418358,
      "dhash": { "target": "a1b2c3d4e5f60718", "source": "a1b2c3d4e5f60718", "distance": 0 }
    }
  ]
}
```

`target` 是站点存储 key，`source` 是这次导入使用的源文件（通常是 Lightroom 导出 JPG），`rawDir` 是原片批次目录。GPS 提取时先用 sidecar 的 `crs:RawFileName` / 同名 stem 把 `source` 映射到 `rawDir` 里的原片，再读 GPS。

## gps.json

结构定义在 `src/lib/trip-gps.ts`，示例：

```json
{
  "trip": "202610CSHK",
  "generatedAt": "2026-12-06T16:27:51",
  "sourceDir": "/Volumes/Raid0 8T/Photo/2026/2026-10 广东香港",
  "rawDirs": ["/Volumes/Raid0 8T/Raw Media/01 Raw Photos/2026/2026-10 广东香港"],
  "mapping": {
    "method": "XMP sidecar first (raw/export, crs:RawFileName), then embedded EXIF IFD; exifr with exiftool fallback",
    "startDate": "2026-10-02",
    "exportDir": "/Volumes/Raid0 8T/Photo/2026/2026-10 广东香港",
    "rawDirs": ["/Volumes/Raid0 8T/Raw Media/01 Raw Photos/2026/2026-10 广东香港"]
  },
  "stats": {
    "totalPhotos": 46,
    "withGps": 46,
    "gpsRatio": 1.0,
    "gpsSource": { "xmp": 30, "embedded": 10, "exiftool": 6 },
    "gpsStatus": { "Measurement Void": 1 },
    "byDay": [{ "day": 1, "date": "2026-10-02", "count": 17, "bbox": [116.664797, 23.322718, 116.715918, 23.355189] }],
    "outliers": [
      { "day": 2, "km": 46.6, "from": "trips/guangdong-hk/043.webp", "to": "trips/guangdong-hk/044.webp", "fromTime": "2026-10-03T15:56:52", "toTime": "2026-10-03T21:12:49" }
    ],
    "voidPoints": [
      { "photo": "trips/dangling/012.webp", "day": 3, "status": "Measurement Void", "time": "2026-10-04T09:12:00" }
    ]
  },
  "days": [
    {
      "index": 1,
      "date": "2026-10-02",
      "count": 17,
      "gpsCount": 17,
      "bbox": [116.664797, 23.322718, 116.715918, 23.355189],
      "points": [
        {
          "photo": "trips/guangdong-hk/001.webp",
          "file": "广东香港-001.jpg",
          "source": "/Volumes/Raid0 8T/Raw Media/.../DSC07894.ARW",
          "exportSource": "/Volumes/Raid0 8T/Photo/2026/2026-10 广东香港/广东香港-001.jpg",
          "rawSource": "/Volumes/Raid0 8T/Raw Media/.../DSC07894.ARW",
          "sidecar": "/Volumes/Raid0 8T/Raw Media/.../DSC07894.xmp",
          "time": "2026-10-02T10:21:27",
          "lat": 23.352837,
          "lng": 116.674529,
          "gpsSource": "xmp",
          "gpsStatus": "Measurement Void"
        }
      ]
    }
  ]
}
```

`count` 是当天照片总数，`gpsCount` 是有 GPS 的点位数；`points` 里没有 GPS 的照片不会被补点。`gpsSource` 取 `xmp` / `embedded` / `exiftool`；`gpsStatus` 为 `Measurement Void` 的点保留但应提示用户可剔除。`(0,0)` 视为无效坐标，不会写入。

### GPS 工具链与映射

1. **导出图通常没有 GPS**：Lightroom 导出的 JPG 只是成片，GPS 在原片 ARW/HEIC/DNG 或 sidecar 里。`extract-gps.mjs` 同时读导出目录与 `--raw-dir` 原片目录。
2. **映射回原片**：优先读原片/导出图同名 XMP sidecar 的 `crs:RawFileName`，在 `--raw-dir` 索引里找对应原片；没有 sidecar 时按同名 stem 匹配。
3. **工具优先级**：XMP sidecar → exifr 内嵌 EXIF IFD → exiftool。exiftool 是权威校验与回退（独立版 13.x，本次 13.65）。
4. **exifr 的坑**：`xmp: true` 会遮蔽部分 iPhone DNG 的 GPS IFD，脚本故意不加；exifr 读不出 DJI DNG 的 GPS，必须 exiftool 回退。
5. **0 覆盖诊断**：脚本会打印导出/原片目录是否存在、原片索引数量、sidecar 数量、exiftool 版本，以及同一张样片的 XMP/exifr/exiftool 读数。不要直接下「没有 GPS」结论。
6. **无效值**：DJI 的 `(0,0)` 剔除；`GPSStatus = Measurement Void` 保留并记录，交付时提示可剔除。

## track-dayN.json

```json
{
  "type": "FeatureCollection",
  "name": "麦理浩径一二段精华",
  "features": [
    {
      "type": "Feature",
      "properties": { "name": "麦理浩径一二段精华", "day": 5 },
      "geometry": {
        "type": "LineString",
        "coordinates": [[114.372778, 22.364422], [114.372738, 22.364389]]
      }
    }
  ]
}
```

坐标顺序是 `[lng, lat]`；活动页会转成 Leaflet 的 `[lat, lng]`，并按 `feature.properties.day` 自动匹配当天显示，不写死 Day5。多段轨迹保持多个 Feature。轨迹日期与 `start-date` 推算的 Day 不一致或跨年时，`parse-track.mjs` 默认停止，确认后加 `--allow-mismatch` 并在报告里说明。

## content/trips/<slug>.json

结构定义在 `src/lib/trips.ts`，示例：

```json
{
  "slug": "202610CSHK",
  "title": "潮汕 香港",
  "subtitle": "114 photos · 5 days",
  "date": "2026-10",
  "destination": "Shenzhen · Hong Kong",
  "cover": "trips/guangdong-hk/001.webp",
  "stats": { "days": 5, "photos": 114 },
  "projection": { "center": [114.1, 22.45], "scale": 1600 },
  "days": [
    {
      "index": 1,
      "title": "Day 01",
      "subtitle": "2026-10-02",
      "date": "2026-10-02",
      "coords": [114.05, 22.55],
      "stats": { "photos": 17 },
      "cover": "trips/guangdong-hk/001.webp",
      "photos": ["trips/guangdong-hk/001.webp", "trips/guangdong-hk/002.webp"]
    }
  ]
}
```

`coords` 与 `projection.center` 都是 `[lng, lat]`。照片页按 `days[].photos` 渲染；活动页按 `gps.json` 渲染，两者可以不同。

## 视频数据结构

行程页当前使用 `src/components/trip-page-client.tsx` 顶部的 `TRIP_VIDEOS`：

```ts
const TRIP_VIDEOS = [
  {
    bvid: 'BV1zaypzREPp',
    title: '麦理浩径｜最拥挤的城，却把一半留给山海',
    short: '麦理浩径',
    cover: 'https://i2.hdslb.com/bfs/archive/...jpg@480w_270h_1c.webp',
  },
];
```

背景播放地址由 `bilibiliStreamUrl(bvid)` 生成：`/api/bilibili-stream?bvid=<bvid>`。签名流地址会过期，不要写进代码。

视频卡片尺寸固定：手机 `w-[160px]`（160×90），桌面 `md:w-[200px]`（200×112.5），`aspect-video`；间距 `gap-3 md:gap-4`（12/16px）。1 条居中不放大，多条不压缩，容器横滑，`scrollIntoView({ inline: 'center' })` 自动滚到选中项。新增行程不要改这些样式。

首页视频库是另一套 Supabase `videos` 表（`/api/videos`），字段为 `title/location/date/embedUrl/coverImage/order`；除非用户明确要求，不要和行程页 `TRIP_VIDEOS` 混用。

## 徒步说明 hikingNotes

`settings.json` 按天配置，活动页只在对应 Day 显示：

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

样式在 `TripActivitiesView` 中固化：左上角，与左下标题同一 `34%` 栅格左对齐，纯文字无背景；kicker 14px 大写 tracking，标题 20-22px，里程/爬升 `tabular-nums`，文字阴影。地图顶部预留：有说明时手机 212px / 桌面 214px，无说明 96/72px。`build-trip-content.mjs` 支持 `--hiking-notes`、`--hiking-notes-file`、`--hiking-notes-from-track`。

## 活动页排除清单

在 `trip-page-client.tsx` 的 `TripActivitiesView` 中：

```ts
const dropByDay: Record<number, Set<string>> = {
  3: new Set(['063.webp', '064.webp', '065.webp']),
  5: new Set(['098.webp']),
};
```

- key 是 `Day` 编号。
- value 是照片文件名（不含目录），按 `point.photo.split('/').pop()` 匹配。
- 只过滤活动页点位，照片页 `days[].photos` 不受影响。
- 保留这个映射作为唯一排除机制，不要把过滤逻辑散落到其它组件。

## 本地瓦片 manifest

`download-trip-tiles.mjs` 会：

- 写/更新 `.manifest-<slug>.json`（按 slug 累加，保留该 slug 历史瓦片）。
- **覆盖** `public/tiles/manifest.json`，内容只包含当前 slug 的瓦片。

新 slug 下载前先备份 `public/tiles/manifest.json`，下载后把旧 tiles 与当前 tiles 合并再写回；不要删除其他 slug 的 `.manifest-*.json`，否则下次该 slug 的历史瓦片会丢。

## 代码读取位置

| 逻辑 | 文件 |
|------|------|
| 行程页路由与 `trips` 映射 | `src/app/trips/[slug]/page.tsx` |
| 内容类型 | `src/lib/trips.ts` |
| GPS/轨迹类型 | `src/lib/trip-gps.ts` |
| GPS/轨迹读取 | `src/lib/trip-gps-server.ts` |
| 设置清洗与合并 | `src/lib/trip-settings.ts` |
| 设置读写 | `src/lib/trip-settings-server.ts` |
| 行程页三视图、TRIP_VIDEOS、dropByDay | `src/components/trip-page-client.tsx` |
| 活动页地图、金色轨迹 | `src/components/trip-activities-map.tsx` |
| 图片代理与缩略图 | `src/app/api/image/[...key]/route.ts`、`src/lib/thumbnails.ts` |
| B 站视频流 | `src/app/api/bilibili-stream/route.ts` |
| 瓦片下载 | `scripts/download-trip-tiles.mjs` |

## 验收报告模板

```text
行程：<title>（<slug>）
地址：/trips/<slug>
GPS：X/Y 张有 GPS（XMP a / 内嵌 exifr b / exiftool c）；Measurement Void d 个（可剔除）
照片：N 张
Day 01  date  照片 n  GPS n  活动页 n  排除 n
Day 02  ...
活动页：P 个点位（GPS P，排除 K）
视频：V 条
轨迹：track-dayN  S 段 / Q 点 / D km / 爬升 A m（Day N）
徒步说明：Day N kicker / title / D km / A m（共 X 天）
瓦片：public/tiles/manifest.json T 张，已与旧清单合并
部署：docker compose build + --force-recreate home-tobi
三视图：照片 / 视频 / 活动 均通过
```


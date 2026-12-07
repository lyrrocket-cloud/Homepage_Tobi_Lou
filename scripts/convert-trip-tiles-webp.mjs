#!/usr/bin/env node
/**
 * 扫描 public/tiles 下的 PNG，在同路径生成同名 .webp，quality=75。
 *
 * 特性：
 *   - 断点跳过：已存在且非空的 .webp 会被跳过（除非 --force）
 *   - 默认不删除原 PNG；本脚本不做任何清理动作
 *   - 输出：转换数 / 跳过数 / 原 PNG 总字节 / WebP 总字节 / 压缩比例
 *   - 使用 sharp（项目已有）
 *
 * 示例：
 *   node scripts/convert-trip-tiles-webp.mjs
 *   node scripts/convert-trip-tiles-webp.mjs --force          # 强制重写所有 .webp
 *   node scripts/convert-trip-tiles-webp.mjs --quality 80
 *   node scripts/convert-trip-tiles-webp.mjs --dry-run         # 只统计不写文件
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { args[key] = next; i++; }
    else args[key] = true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const quality = Number(args.quality ?? 75);
const force = Boolean(args.force);
const dryRun = Boolean(args['dry-run']);
const outRoot = path.resolve(ROOT, String(args.out ?? 'public/tiles'));

function walkPngs(dir) {
  const out = [];
  const queue = [dir];
  while (queue.length) {
    const cur = queue.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); }
    catch { continue; }
    for (const ent of entries) {
      const p = path.join(cur, ent.name);
      if (ent.isDirectory()) queue.push(p);
      else if (ent.isFile() && ent.name.toLowerCase().endsWith('.png')) out.push(p);
    }
  }
  return out.sort();
}

async function main() {
  if (!fs.existsSync(outRoot)) { console.error(`目录不存在：${outRoot}`); process.exit(1); }
  if (!(quality >= 1 && quality <= 100)) { console.error(`quality 必须在 1-100 之间，当前 ${quality}`); process.exit(1); }

  const pngs = walkPngs(outRoot);
  if (!pngs.length) { console.log(`目录 ${outRoot} 下没有 PNG，跳过`); return; }

  let converted = 0;
  let skipped = 0;
  let failed = 0;
  let pngBytes = 0;
  let webpBytes = 0;

  for (const pngPath of pngs) {
    const webpPath = pngPath.replace(/\.png$/i, '.webp');
    let stPng;
    try { stPng = await fsp.stat(pngPath); } catch { continue; }
    pngBytes += stPng.size;

    let stWebp;
    try { stWebp = await fsp.stat(webpPath); } catch { stWebp = null; }

    if (!force && stWebp && stWebp.size > 0) {
      skipped++;
      webpBytes += stWebp.size;
      continue;
    }
    if (dryRun) { converted++; continue; }

    try {
      const tmp = `${webpPath}.tmp-${process.pid}`;
      await sharp(pngPath).webp({ quality }).toFile(tmp);
      await fsp.rename(tmp, webpPath);
      const st = await fsp.stat(webpPath);
      webpBytes += st.size;
      converted++;
    } catch (e) {
      failed++;
      console.error(`  失败 ${path.relative(ROOT, pngPath)}: ${e.message}`);
    }
  }

  const pct = pngBytes > 0 ? ((webpBytes / pngBytes) * 100).toFixed(1) : '0.0';
  const savedMb = ((pngBytes - webpBytes) / 1024 / 1024).toFixed(2);

  console.log(`\nWebP 转换结果（quality=${quality}${dryRun ? '  DRY-RUN' : ''}，force=${force}）`);
  console.log(`目录：${outRoot}`);
  console.log(`PNG 总数：${pngs.length}  转换：${converted}  跳过：${skipped}  失败：${failed}`);
  console.log(`PNG 体积：${(pngBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`WebP 体积：${(webpBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`压缩比：${pct}%  节省：${savedMb} MB`);
}

main().catch(e => { console.error(e); process.exit(1); });

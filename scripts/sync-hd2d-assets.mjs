#!/usr/bin/env node
// Sync and convert all HD-2D backgrounds and transparent sprite sheets from Google Drive
// into assets/hd2d/ and generate assets/data/dungeon-hd2d-manifest.json.
//
// Usage:
//   node scripts/sync-hd2d-assets.mjs --ids <hd2d_drive_ids.json> --delivery <delivery_xlsx_dir> --enemy-csv <enemy_classification.csv>
//
// Resumable: already-converted non-empty .webp files are skipped while preserving manifest data.

import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const execFileAsync = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BG_OUT = resolve(ROOT, 'assets/hd2d/backgrounds');
const SP_OUT = resolve(ROOT, 'assets/hd2d/sprites');
const MANIFEST_OUT = resolve(ROOT, 'assets/data/dungeon-hd2d-manifest.json');

const SIZE_CANVAS = {
  '小': [200, 200],
  '中': [210, 190],
  '大': [230, 220],
  'ボス': [256, 256],
};

// Native GIF frame delays matching the delivered assets.
function defaultFrameDelay(motion, frameCount) {
  if (motion === 'defeat_curl' && frameCount === 4) return [150, 150, 150, 750];
  if (motion === 'idle') return 120;
  if (motion.startsWith('attack')) return 100;
  return 150;
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isPng = buf => buf && buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC);

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--') && i + 1 < argv.length) {
      args[argv[i].slice(2)] = argv[++i];
    }
  }
  return args;
}

function parseEnemySizes(csvText) {
  const map = new Map();
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  for (const line of lines.slice(1)) {
    const parts = line.split(',');
    if (parts[0] && parts[2]) map.set(parts[0].trim(), parts[2].trim());
  }
  return map;
}

async function readExpectedFromDelivery(deliveryDir) {
  const ss = await readFile(resolve(deliveryDir, 'xl/sharedStrings.xml'), 'utf8');
  const strings = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m =>
    [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')
  );
  async function parseSheet(file) {
    const xml = await readFile(resolve(deliveryDir, 'xl/worksheets', file), 'utf8');
    const rows = [];
    for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const vals = {};
      for (const cm of rm[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g)) {
        const col = cm[1], attrs = cm[2], body = cm[3];
        const vm = body.match(/<v>([\s\S]*?)<\/v>/);
        if (!vm) continue;
        vals[col] = /t="s"/.test(attrs) ? strings[Number(vm[1])] : vm[1];
      }
      if (vals.H && vals.H !== 'ファイル名(変更禁止)') rows.push(vals);
    }
    return rows;
  }
  const enemies = await parseSheet('sheet1.xml');
  const players = await parseSheet('sheet2.xml');
  const items = [];
  for (const r of players) {
    const m = r.H.match(/^(PC_[A-Z]+_[MF])_(.+)\.gif$/);
    if (!m) throw new Error('Unexpected player row: ' + r.H);
    items.push({ kind: 'player', charId: m[1], motion: m[2], sheetName: r.H.replace(/\.gif$/, '_sheet.png'), size: 'player' });
  }
  for (const r of enemies) {
    const m = r.H.match(/^((?:foe|boss)_l\d+(?:_\d+)?)_(.+)\.gif$/);
    if (!m) throw new Error('Unexpected enemy row: ' + r.H);
    items.push({ kind: 'enemy', charId: m[1], motion: m[2], sheetName: r.H.replace(/\.gif$/, '_sheet.png'), size: r.G || '小' });
  }
  return items;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function downloadDrivePng(fileId, tmpPath) {
  const urls = [
    `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${fileId}`
  ];
  for (const url of urls) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(25000) });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (isPng(buf)) return buf;
        }
      } catch {
        // fallback below
      }
      await sleep(300 * attempt);
    }
  }
  // Fallback to authenticated gdrive CLI
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      await execFileAsync('gdrive', ['readonly', 'download', fileId, '--out', tmpPath]);
      const buf = await readFile(tmpPath);
      if (isPng(buf)) return buf;
    } catch {
      await sleep(1500 * attempt);
    }
  }
  throw new Error('Failed to download PNG for Drive ID ' + fileId);
}

async function computeAutoFogColor(pngBuf) {
  const { data, info } = await sharp(pngBuf).raw().toBuffer({ resolveWithObject: true });
  const topRows = Math.max(1, Math.floor(info.height * 0.08));
  const pixels = [];
  for (let y = 0; y < topRows; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
      pixels.push([r, g, b, (r + g + b) / 3]);
    }
  }
  const lums = pixels.map(p => p[3]).sort((a, b) => a - b);
  const p60 = lums[Math.floor(0.6 * (lums.length - 1))];
  let sr = 0, sg = 0, sb = 0, cnt = 0;
  for (const p of pixels) {
    if (p[3] >= p60) { sr += p[0]; sg += p[1]; sb += p[2]; cnt++; }
  }
  if (!cnt) return [0.7, 0.7, 0.7];
  return [
    Math.min(1, Math.max(0, +(sr / cnt).toFixed(3))),
    Math.min(1, Math.max(0, +(sg / cnt).toFixed(3))),
    Math.min(1, Math.max(0, +(sb / cnt).toFixed(3))),
  ];
}

async function measureSpriteSheet(buf, expectedFw, expectedFh, isIdle) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (data[3] !== 0) {
    throw new Error(`Sprite sheet corner pixel is NOT transparent (alpha=${data[3]})`);
  }
  let fw = expectedFw, fh = expectedFh;
  let frames;
  if (info.height === fh && info.width % fw === 0) {
    frames = info.width / fw;
  } else {
    frames = Math.max(1, Math.round(info.width / fw));
    fw = Math.round(info.width / frames);
    fh = info.height;
    console.warn(`  [anomaly] expected ${expectedFw}x${expectedFh}, got ${info.width}x${info.height} -> ${frames}x(${fw}x${fh})`);
  }
  let bbox = null;
  let idleBbox = null;
  if (isIdle) {
    let x0 = fw, y0 = fh, x1 = 0, y1 = 0;
    let ux0 = fw, uy0 = fh, ux1 = 0, uy1 = 0;
    for (let fi = 0; fi < frames; fi++) {
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fw; x++) {
          if (data[(y * info.width + (fi * fw + x)) * 4 + 3] > 10) {
            if (fi === 0) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
            if (x < ux0) ux0 = x;
            if (x > ux1) ux1 = x;
            if (y < uy0) uy0 = y;
            if (y > uy1) uy1 = y;
          }
        }
      }
    }
    bbox = x1 >= x0 ? [x0, y0, x1, y1] : [0, 0, fw - 1, fh - 1];
    idleBbox = ux1 >= ux0 ? [ux0, uy0, ux1, uy1] : bbox.slice();
  }
  return { fw, fh, frames, bbox, idleBbox };
}

async function fileOk(p) {
  try { return (await stat(p)).size > 100; } catch { return false; }
}

const MIRROR_PLAYER_ENEMIES = Object.freeze({
  foe_l055_1: 'dark',
  foe_l097_2: 'exact',
});

async function main() {
  const args = parseArgs(process.argv);
  if (!args.ids || !args.delivery || !args['enemy-csv']) {
    throw new Error('Usage: node scripts/sync-hd2d-assets.mjs --ids <json> --delivery <dir> --enemy-csv <csv>');
  }
  await mkdir(BG_OUT, { recursive: true });
  await mkdir(SP_OUT, { recursive: true });
  const tmpDir = resolve(ROOT, '.tmp/hd2d-sync');
  await mkdir(tmpDir, { recursive: true });

  const idMap = JSON.parse(await readFile(args.ids, 'utf8'));
  const enemySizes = parseEnemySizes(await readFile(args['enemy-csv'], 'utf8'));
  const expectedSprites = await readExpectedFromDelivery(args.delivery);

  let manifest = existsSync(MANIFEST_OUT)
    ? JSON.parse(await readFile(MANIFEST_OUT, 'utf8'))
    : { version: 1, stage: { width: 1672, height: 941 }, fogColors: {}, players: {}, enemies: {} };

  const saveManifest = () => writeFile(MANIFEST_OUT, JSON.stringify(manifest));

  // --- 1. Backgrounds ---
  const bgJobs = [];
  for (let layer = 1; layer <= 100; layer++) {
    const name = `BG_L${String(layer).padStart(3, '0')}.png`;
    const fileId = idMap.backgrounds[name];
    if (!fileId) throw new Error('Missing background Drive ID: ' + name);
    const outPath = resolve(BG_OUT, name.replace(/\.png$/, '.webp'));
    bgJobs.push({ layer, name, fileId, outPath });
  }
  let bgDone = 0, bgSkipped = 0;
  let bgIdx = 0;
  const bgWorker = async (wid) => {
    const tmpPath = resolve(tmpDir, `bg_${wid}.png`);
    while (true) {
      const i = bgIdx++;
      if (i >= bgJobs.length) return;
      const job = bgJobs[i];
      if ((await fileOk(job.outPath)) && manifest.fogColors[String(job.layer)]) {
        bgDone++; bgSkipped++; continue;
      }
      const buf = await downloadDrivePng(job.fileId, tmpPath);
      const fog = await computeAutoFogColor(buf);
      await sharp(buf).webp({ quality: 85, effort: 5 }).toFile(job.outPath);
      manifest.fogColors[String(job.layer)] = fog;
      bgDone++;
      if (bgDone % 20 === 0 || bgDone === bgJobs.length) {
        await saveManifest();
        console.log(`[BG] ${bgDone}/${bgJobs.length} (skipped ${bgSkipped})`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, (_, i) => bgWorker(i)));
  await saveManifest();
  console.log(`[BG] Complete: ${bgDone}/100`);

  // --- 2. Sprites ---
  let spDone = 0, spSkipped = 0, spIdx = 0;
  const totalSp = expectedSprites.length;
  const spWorker = async (wid) => {
    const tmpPath = resolve(tmpDir, `sp_${wid}.png`);
    while (true) {
      const i = spIdx++;
      if (i >= totalSp) return;
      const item = expectedSprites[i];
      if (item.kind === 'enemy' && Object.hasOwn(MIRROR_PLAYER_ENEMIES, item.charId)) {
        manifest.enemies[item.charId] = {
          mirrorPlayer: true,
          mirrorVariant: MIRROR_PLAYER_ENEMIES[item.charId],
        };
        spDone++; spSkipped++; continue;
      }
      const info = idMap.sheets[item.sheetName];
      if (!info?.id) throw new Error('Missing sprite sheet Drive ID: ' + item.sheetName);
      const charDir = resolve(SP_OUT, item.charId);
      const outPath = resolve(charDir, `${item.motion}.webp`);
      const bucket = item.kind === 'player' ? manifest.players : manifest.enemies;
      const existingChar = bucket[item.charId];
      const hasMeta = Boolean(existingChar?.motions?.[item.motion] && (item.motion !== 'idle' || (existingChar.bbox && (item.kind !== 'player' || existingChar.idleBbox))));
      if ((await fileOk(outPath)) && hasMeta) {
        spDone++; spSkipped++; continue;
      }
      await mkdir(charDir, { recursive: true });
      const buf = await downloadDrivePng(info.id, tmpPath);
      const sizeLabel = item.kind === 'player' ? null : (enemySizes.get(item.charId) || item.size || '小');
      const [expFw, expFh] = item.kind === 'player' ? [240, 210] : (SIZE_CANVAS[sizeLabel] || [200, 200]);
      const m = await measureSpriteSheet(buf, expFw, expFh, item.motion === 'idle');
      await sharp(buf).webp({ lossless: true, effort: 6 }).toFile(outPath);
      const entry = (bucket[item.charId] ||= {
        ...(item.kind === 'enemy' ? { size: sizeLabel } : {}),
        fw: m.fw,
        fh: m.fh,
        bbox: null,
        attacks: [],
        motions: {}
      });
      entry.fw = m.fw;
      entry.fh = m.fh;
      if (m.bbox) entry.bbox = m.bbox;
      if (item.kind === 'player' && m.idleBbox) entry.idleBbox = m.idleBbox;
      entry.motions[item.motion] = { f: m.frames, d: defaultFrameDelay(item.motion, m.frames) };
      spDone++;
      if (spDone % 100 === 0 || spDone === totalSp) {
        await saveManifest();
        console.log(`[SP] ${spDone}/${totalSp} (skipped ${spSkipped})`);
      }
    }
  };
  await Promise.all(Array.from({ length: 10 }, (_, i) => spWorker(i)));

  // Normalize attacks lists deterministically
  const attackOrder = ['attack', 'attack2', 'attack3'];
  for (const [enemyId, variant] of Object.entries(MIRROR_PLAYER_ENEMIES)) {
    manifest.enemies[enemyId] = { mirrorPlayer: true, mirrorVariant: variant };
  }
  for (const bucket of [manifest.players, manifest.enemies]) {
    for (const entry of Object.values(bucket)) {
      if (entry.mirrorPlayer) continue;
      entry.attacks = attackOrder.filter(name => Boolean(entry.motions?.[name]));
    }
  }
  await saveManifest();
  console.log(`[SP] Complete: ${spDone}/${totalSp}`);
  console.log(`Manifest saved: ${MANIFEST_OUT}`);
  console.log(`Players: ${Object.keys(manifest.players).length}, Enemies: ${Object.keys(manifest.enemies).length}, FogColors: ${Object.keys(manifest.fogColors).length}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

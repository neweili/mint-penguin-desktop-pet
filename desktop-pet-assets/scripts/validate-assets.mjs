import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharpModule = process.env.CODEX_NODE_MODULES
  ? path.join(process.env.CODEX_NODE_MODULES, "sharp")
  : "sharp";
const sharp = require(sharpModule);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, "..");
const svgRoot = path.join(root, "assets");
const pngRoot = path.join(root, "exports");

async function walk(dir) {
  const results = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...(await walk(fullPath)));
    else results.push(fullPath);
  }
  return results;
}

const missingPngs = [];
const svgFiles = (await walk(svgRoot)).filter((file) => file.endsWith(".svg"));
for (const file of svgFiles) {
  const relative = path.relative(svgRoot, file).replace(/\\/g, "/");
  if (!relative.startsWith("effects/")) continue;
  if (relative === "effects/shadow.svg") continue;
  if (!relative.match(/-(00|01|02)\.svg$/)) continue;
  const matches = svgFiles.filter((candidate) => {
    const stem = path.basename(relative, ".svg").replace(/-\d\d$/, "");
    return path.basename(candidate).startsWith(`${stem}-`);
  });
  if (matches.length < 2) missingPngs.push(relative);
}

const pngFiles = (await walk(pngRoot)).filter((file) => file.endsWith(".png"));
const failures = [];
let transparentCount = 0;

for (const file of pngFiles) {
  const image = sharp(file);
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height) {
    failures.push(`${path.relative(root, file)}: no dimensions`);
    continue;
  }

  const { data, info } = await image
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let minAlpha = 255;
  let maxAlpha = 0;
  let opaquePixels = 0;
  for (let index = 3; index < data.length; index += info.channels) {
    const alpha = data[index];
    minAlpha = Math.min(minAlpha, alpha);
    maxAlpha = Math.max(maxAlpha, alpha);
    if (alpha > 0) opaquePixels += 1;
  }
  if (maxAlpha === 0) failures.push(`${path.relative(root, file)}: fully transparent`);
  if (minAlpha === 0) transparentCount += 1;
  if (opaquePixels === 0) failures.push(`${path.relative(root, file)}: no visible pixels`);
}

const previewPath = path.join(root, "preview", "contact-sheet.png");
await fs.access(previewPath);

console.log(`SVG sources: ${svgFiles.length}`);
console.log(`PNG exports: ${pngFiles.length}`);
console.log(`PNG files with transparent background: ${transparentCount}`);
console.log(`Missing effect frame groups: ${missingPngs.length}`);
console.log(`Failures: ${failures.length}`);

if (missingPngs.length || failures.length) {
  if (missingPngs.length) console.error("Incomplete effect groups:", missingPngs);
  if (failures.length) console.error(failures.join("\n"));
  process.exit(1);
}

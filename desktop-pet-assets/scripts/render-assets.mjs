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
const sourceRoot = path.join(root, "assets");
const exportRoot = path.join(root, "exports");
const previewRoot = path.join(root, "preview");

const lists = {
  character: [
    "idle",
    "walk-a",
    "walk-b",
    "click",
    "happy",
    "sleep",
    "eat",
    "clean",
    "drag",
  ],
  items: [
    "fish",
    "apple",
    "milk",
    "donut",
    "ball",
    "bubble-bath",
    "scarf",
    "star-charm",
  ],
  stats: ["hunger", "mood", "energy", "clean", "coin", "level"],
  actions: [
    "feed",
    "play",
    "pet",
    "clean",
    "sleep",
    "bag",
    "shop",
    "settings",
    "pin",
    "close",
    "sound",
  ],
  ui: ["bubble-default", "bubble-alert", "panel-bg", "button-primary", "button-secondary"],
  effects: [
    "heart-00",
    "heart-01",
    "heart-02",
    "sparkle-00",
    "sparkle-01",
    "sparkle-02",
    "bubble-00",
    "bubble-01",
    "bubble-02",
    "zzz-00",
    "zzz-01",
    "shadow",
  ],
};

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function renderSvg(relativePath, outputPath, width, height) {
  const input = path.join(sourceRoot, relativePath);
  await ensureDir(path.dirname(outputPath));
  await sharp(input, { density: 192 })
    .resize(width, height, { fit: "contain" })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
}

async function makeSheet(name, prefix, outputWidth, outputHeight) {
  const files = lists.effects.filter((entry) => entry.startsWith(prefix));
  const composites = [];
  for (let index = 0; index < files.length; index += 1) {
    const input = path.join(sourceRoot, "effects", `${files[index]}.svg`);
    const frame = await sharp(input, { density: 192 })
      .resize(256, 256, { fit: "contain" })
      .png()
      .toBuffer();
    composites.push({ input: frame, left: index * 256, top: 0 });
  }
  const outputPath = path.join(exportRoot, "effects", `${name}-sheet.png`);
  await sharp({
    create: {
      width: outputWidth,
      height: outputHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
}

function previewBackground() {
  return Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="2200" height="1600">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#f4fff9"/>
          <stop offset=".55" stop-color="#dff3ef"/>
          <stop offset="1" stop-color="#c8e3e5"/>
        </linearGradient>
        <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#173044" flood-opacity=".12"/>
        </filter>
      </defs>
      <rect width="2200" height="1600" fill="url(#bg)"/>
      <circle cx="1980" cy="110" r="250" fill="#fff" opacity=".28"/>
      <circle cx="80" cy="1470" r="230" fill="#8fe4d4" opacity=".18"/>
      <text x="80" y="92" font-family="Microsoft YaHei, sans-serif" font-size="46" font-weight="700" fill="#173044">薄荷围巾企鹅 · 首批 UI 素材</text>
      <text x="82" y="130" font-family="Microsoft YaHei, sans-serif" font-size="20" fill="#4d6b7a">原创桌宠角色 / 状态动作 / 图标 / 物品 / 界面组件</text>
      <text x="80" y="190" font-family="Microsoft YaHei, sans-serif" font-size="24" font-weight="700" fill="#35586a">角色状态 · CHARACTER POSES</text>
      <g font-family="Microsoft YaHei, sans-serif" font-size="18" fill="#35586a" text-anchor="middle">
        <text x="215" y="438">idle</text><text x="625" y="438">walk A</text><text x="1035" y="438">walk B</text><text x="1445" y="438">click</text><text x="1855" y="438">happy</text>
        <text x="215" y="768">sleep</text><text x="625" y="768">eat</text><text x="1035" y="768">clean</text><text x="1445" y="768">drag</text>
      </g>
      <g filter="url(#shadow)" fill="#fffdf8" stroke="#b9d9d4" stroke-width="2">
        <rect x="55" y="210" width="320" height="250" rx="34"/><rect x="465" y="210" width="320" height="250" rx="34"/>
        <rect x="875" y="210" width="320" height="250" rx="34"/><rect x="1285" y="210" width="320" height="250" rx="34"/>
        <rect x="1695" y="210" width="320" height="250" rx="34"/>
        <rect x="55" y="540" width="320" height="250" rx="34"/><rect x="465" y="540" width="320" height="250" rx="34"/>
        <rect x="875" y="540" width="320" height="250" rx="34"/><rect x="1285" y="540" width="320" height="250" rx="34"/>
      </g>
      <text x="80" y="850" font-family="Microsoft YaHei, sans-serif" font-size="24" font-weight="700" fill="#35586a">物品 · ITEMS</text>
      <text x="80" y="1080" font-family="Microsoft YaHei, sans-serif" font-size="24" font-weight="700" fill="#35586a">状态与操作图标 · ICONS</text>
      <text x="80" y="1260" font-family="Microsoft YaHei, sans-serif" font-size="24" font-weight="700" fill="#35586a">界面组件 · UI COMPONENTS</text>
      <text x="1650" y="1260" font-family="Microsoft YaHei, sans-serif" font-size="24" font-weight="700" fill="#35586a">应用图标</text>
      <g filter="url(#shadow)" fill="#fffdf8" stroke="#b9d9d4" stroke-width="2">
        <rect x="55" y="865" width="320" height="190" rx="28"/><rect x="395" y="865" width="320" height="190" rx="28"/>
        <rect x="735" y="865" width="320" height="190" rx="28"/><rect x="1075" y="865" width="320" height="190" rx="28"/>
        <rect x="1415" y="865" width="320" height="190" rx="28"/><rect x="1755" y="865" width="320" height="190" rx="28"/>
        <rect x="55" y="1090" width="2085" height="130" rx="28"/>
        <rect x="55" y="1275" width="1510" height="260" rx="28"/>
        <rect x="1615" y="1275" width="525" height="260" rx="28"/>
      </g>
    </svg>
  `);
}

async function makeContactSheet() {
  const composites = [];
  const characterSize = 300;
  const characterPositions = [
    [65, 175],
    [475, 175],
    [885, 175],
    [1295, 175],
    [1705, 175],
    [65, 505],
    [475, 505],
    [885, 505],
    [1295, 505],
  ];

  for (let index = 0; index < lists.character.length; index += 1) {
    const file = path.join(sourceRoot, "character", `${lists.character[index]}.svg`);
    const image = await sharp(file, { density: 192 })
      .resize(characterSize, characterSize, { fit: "contain" })
      .png()
      .toBuffer();
    composites.push({ input: image, left: characterPositions[index][0], top: characterPositions[index][1] });
  }

  for (let index = 0; index < lists.items.length; index += 1) {
    const file = path.join(sourceRoot, "items", `${lists.items[index]}.svg`);
    const image = await sharp(file, { density: 192 }).resize(145, 145).png().toBuffer();
    const left = 55 + index * 340 + 88;
    composites.push({ input: image, left, top: 880 });
  }

  const iconGroups = [
    ...lists.stats.map((name) => path.join(sourceRoot, "icons", "stats", `${name}.svg`)),
    ...lists.actions.map((name) => path.join(sourceRoot, "icons", "actions", `${name}.svg`)),
  ];
  for (let index = 0; index < iconGroups.length; index += 1) {
    const icon = await sharp(iconGroups[index], { density: 192 })
      .resize(62, 62, { fit: "contain" })
      .png()
      .toBuffer();
    composites.push({ input: icon, left: 100 + index * 112, top: 1120 });
  }

  const bubble = await sharp(path.join(sourceRoot, "ui", "bubble-default.svg"), { density: 192 })
    .resize(720, 360, { fit: "contain" })
    .png()
    .toBuffer();
  composites.push({ input: bubble, left: 95, top: 1278 });

  const panel = await sharp(path.join(sourceRoot, "ui", "panel-bg.svg"), { density: 192 })
    .resize(280, 280, { fit: "contain" })
    .png()
    .toBuffer();
  composites.push({ input: panel, left: 825, top: 1265 });

  const primary = await sharp(path.join(sourceRoot, "ui", "button-primary.svg"), { density: 192 })
    .resize(260, 78, { fit: "contain" })
    .png()
    .toBuffer();
  composites.push({ input: primary, left: 1120, top: 1310 });

  const secondary = await sharp(path.join(sourceRoot, "ui", "button-secondary.svg"), { density: 192 })
    .resize(260, 78, { fit: "contain" })
    .png()
    .toBuffer();
  composites.push({ input: secondary, left: 1120, top: 1400 });

  const appIcon = await sharp(path.join(sourceRoot, "system", "app-icon.svg"), { density: 192 })
    .resize(220, 220, { fit: "contain" })
    .png()
    .toBuffer();
  composites.push({ input: appIcon, left: 1755, top: 1285 });

  await ensureDir(previewRoot);
  await sharp(previewBackground())
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(path.join(previewRoot, "contact-sheet.png"));
}

async function main() {
  for (const name of lists.character) {
    await renderSvg(
      path.join("character", `${name}.svg`),
      path.join(exportRoot, "character", `${name}.png`),
      512,
      512,
    );
  }

  for (const name of lists.items) {
    await renderSvg(
      path.join("items", `${name}.svg`),
      path.join(exportRoot, "items", `${name}.png`),
      256,
      256,
    );
  }

  for (const name of lists.effects) {
    const [width, height] = name === "shadow" ? [512, 128] : [256, 256];
    await renderSvg(
      path.join("effects", `${name}.svg`),
      path.join(exportRoot, "effects", `${name}.png`),
      width,
      height,
    );
  }

  for (const group of ["stats", "actions"]) {
    for (const name of lists[group]) {
      await renderSvg(
        path.join("icons", group, `${name}.svg`),
        path.join(exportRoot, "icons", group, `${name}-48.png`),
        48,
        48,
      );
      await renderSvg(
        path.join("icons", group, `${name}.svg`),
        path.join(exportRoot, "icons", group, `${name}-96.png`),
        96,
        96,
      );
    }
  }

  for (const name of lists.ui) {
    let width = 512;
    let height = 512;
    if (name.startsWith("bubble")) height = 256;
    if (name.startsWith("button")) {
      width = 320;
      height = 96;
    }
    await renderSvg(
      path.join("ui", `${name}.svg`),
      path.join(exportRoot, "ui", `${name}.png`),
      width,
      height,
    );
  }

  await renderSvg(
    path.join("system", "app-icon.svg"),
    path.join(exportRoot, "system", "app-icon-1024.png"),
    1024,
    1024,
  );
  await renderSvg(
    path.join("system", "app-icon.svg"),
    path.join(exportRoot, "system", "app-icon-256.png"),
    256,
    256,
  );
  await renderSvg(
    path.join("system", "tray-icon.svg"),
    path.join(exportRoot, "system", "tray-icon-64.png"),
    64,
    64,
  );

  await makeSheet("heart", "heart-", 768, 256);
  await makeSheet("sparkle", "sparkle-", 768, 256);
  await makeSheet("bubble", "bubble-", 768, 256);
  await makeSheet("zzz", "zzz-", 512, 256);
  await makeContactSheet();

  console.log(`Assets rendered to ${exportRoot}`);
  console.log(`Preview rendered to ${path.join(previewRoot, "contact-sheet.png")}`);
}

await main();

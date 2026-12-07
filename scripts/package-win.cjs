const fs = require("node:fs");
const path = require("node:path");
const asar = require("@electron/asar");
const { ZipArchive } = require("archiver");
const PELibrary = require("pe-library");
const ResEdit = require("resedit");

const root = path.resolve(__dirname, "..");
const releaseRoot = path.join(root, "release");
const outputRoot = path.join(releaseRoot, "win-unpacked");
const electronRoot = path.dirname(require("electron"));
const asarPath = path.join(outputRoot, "resources", "app.asar");
const stagingRoot = path.join(releaseRoot, `.app-staging-${process.pid}`);
const archiveSourceRoot = path.join(releaseRoot, `.archive-source-${process.pid}`);
const appIconPath = path.join(
  root,
  "desktop-pet-assets",
  "exports",
  "system",
  "app-icon-256.png",
);
const zipPath = path.join(releaseRoot, "Mint-Penguin-0.1.0.zip");
const shouldZip = !process.argv.includes("--no-zip");

function assertInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Unsafe output path: ${child}`);
  }
}

function pngToIco(pngBuffer) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(0, 6);
  header.writeUInt8(0, 7);
  header.writeUInt8(0, 8);
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(pngBuffer.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, pngBuffer]);
}

function applyWindowsResources(sourceExe, destinationExe) {
  const executable = PELibrary.NtExecutable.from(fs.readFileSync(sourceExe));
  const resources = PELibrary.NtExecutableResource.from(executable);
  const iconData = pngToIco(fs.readFileSync(appIconPath));
  const iconFile = ResEdit.Data.IconFile.from(iconData);
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    101,
    1033,
    iconFile.icons.map((item) => item.data),
  );

  const versions = ResEdit.Resource.VersionInfo.fromEntries(resources.entries);
  for (const version of versions) {
    version.setFileVersion(0, 1, 0, 0, 1033);
    version.setProductVersion(0, 1, 0, 0, 1033);
    version.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        FileDescription: "Mint Penguin Desktop Pet",
        ProductName: "Mint Penguin",
        OriginalFilename: "Mint Penguin.exe",
        InternalName: "MintPenguin",
      },
    );
    version.outputToResourceEntries(resources.entries);
  }

  resources.outputResource(executable);
  fs.writeFileSync(destinationExe, Buffer.from(executable.generate()));
}

function copyPackagingSources() {
  assertInside(releaseRoot, stagingRoot);
  fs.rmSync(stagingRoot, { recursive: true, force: true });
  fs.mkdirSync(stagingRoot, { recursive: true });
  for (const file of ["package.json"]) {
    fs.copyFileSync(path.join(root, file), path.join(stagingRoot, file));
  }
  for (const directory of ["electron", "src"]) {
    fs.cpSync(path.join(root, directory), path.join(stagingRoot, directory), {
      recursive: true,
    });
  }
  for (const directory of ["assets", "exports"]) {
    fs.cpSync(
      path.join(root, "desktop-pet-assets", directory),
      path.join(stagingRoot, "desktop-pet-assets", directory),
      { recursive: true },
    );
  }
}

function createArchiveSource(source, destination) {
  assertInside(releaseRoot, destination);
  fs.rmSync(destination, { recursive: true, force: true });
  fs.mkdirSync(destination, { recursive: true });
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === "electron.exe" || entry.name.endsWith(".building.exe")) {
        continue;
      }
      const sourcePath = path.join(current, entry.name);
      const destinationPath = path.join(
        destination,
        path.relative(source, sourcePath),
      );
      if (entry.isDirectory()) {
        fs.mkdirSync(destinationPath, { recursive: true });
        walk(sourcePath);
      } else {
        fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
        try {
          fs.linkSync(sourcePath, destinationPath);
        } catch {
          fs.copyFileSync(sourcePath, destinationPath);
        }
      }
    }
  };
  walk(source);
}

async function zipDirectory(source, destination) {
  const output = fs.createWriteStream(destination);
  const archive = new ZipArchive({ zlib: { level: 9 } });
  const completed = new Promise((resolve, reject) => {
    output.on("close", resolve);
    output.on("error", reject);
    archive.on("error", reject);
  });
  archive.pipe(output);
  archive.directory(source, false);
  await archive.finalize();
  await completed;
}

async function main() {
  assertInside(root, releaseRoot);
  assertInside(releaseRoot, outputRoot);
  if (!fs.existsSync(electronRoot)) {
    throw new Error(`Electron runtime not found: ${electronRoot}`);
  }

  fs.mkdirSync(releaseRoot, { recursive: true });
  if (!fs.existsSync(path.join(outputRoot, "electron.exe"))) {
    fs.rmSync(outputRoot, { recursive: true, force: true });
    fs.cpSync(electronRoot, outputRoot, { recursive: true });
  }

  const electronExe = path.join(outputRoot, "electron.exe");
  const productExe = path.join(outputRoot, "Mint Penguin.exe");
  if (fs.existsSync(electronExe)) {
    const temporaryExe = path.join(outputRoot, "Mint Penguin.building.exe");
    applyWindowsResources(electronExe, temporaryExe);
    fs.rmSync(productExe, { force: true });
    fs.renameSync(temporaryExe, productExe);
    try {
      fs.rmSync(electronExe, { force: true });
    } catch {
      // Some antivirus engines briefly lock newly generated executables.
    }
  } else if (!fs.existsSync(productExe)) {
    throw new Error("Neither electron.exe nor Mint Penguin.exe exists.");
  }

  copyPackagingSources();
  fs.mkdirSync(path.dirname(asarPath), { recursive: true });
  fs.rmSync(asarPath, { force: true });
  await asar.createPackage(stagingRoot, asarPath);
  fs.rmSync(stagingRoot, { recursive: true, force: true });

  if (shouldZip) {
    assertInside(releaseRoot, zipPath);
    fs.rmSync(zipPath, { force: true });
    createArchiveSource(outputRoot, archiveSourceRoot);
    await zipDirectory(archiveSourceRoot, zipPath);
    fs.rmSync(archiveSourceRoot, { recursive: true, force: true });
  }

  const size = fs.statSync(productExe).size;
  console.log(
    JSON.stringify(
      {
        executable: productExe,
        executableSizeMB: Number((size / 1024 / 1024).toFixed(1)),
        archive: shouldZip ? zipPath : null,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  fs.rmSync(stagingRoot, { recursive: true, force: true });
  fs.rmSync(archiveSourceRoot, { recursive: true, force: true });
  console.error(error);
  process.exitCode = 1;
});

#!/usr/bin/env node
/**
 * Assemble green portable package into dist-green/:
 *   giflow.exe, lib/{ffmpeg,ffprobe,gifski}.exe, giflow-debug.bat
 *
 * Run after:
 *   tauri build --no-bundle
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const releaseDir = path.join(root, "src-tauri", "target", "release");
const outDir = path.join(root, "dist-green");

function mustExist(p, label) {
  if (!fs.existsSync(p)) {
    console.error(`[package-green] missing ${label}: ${p}`);
    process.exit(1);
  }
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`  ${path.relative(root, dest)}`);
}

mustExist(path.join(releaseDir, "giflow.exe"), "giflow.exe");

const libCandidates = [
  path.join(releaseDir, "lib"),
  path.join(root, "ref", "lib"),
];
const libDir = libCandidates.find((d) =>
  fs.existsSync(path.join(d, "ffmpeg.exe")),
);
if (!libDir) {
  console.error("[package-green] ffmpeg.exe not found under target/release/lib or ref/lib");
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

console.log("[package-green] writing dist-green/");
copyFile(path.join(releaseDir, "giflow.exe"), path.join(outDir, "giflow.exe"));

for (const name of ["ffmpeg.exe", "ffprobe.exe", "gifski.exe"]) {
  const src = path.join(libDir, name);
  mustExist(src, name);
  copyFile(src, path.join(outDir, "lib", name));
}

const debugBat = path.join(releaseDir, "giflow-debug.bat");
const debugBatSrc = fs.existsSync(debugBat)
  ? debugBat
  : path.join(root, "src-tauri", "giflow-debug.bat");
if (fs.existsSync(debugBatSrc)) {
  copyFile(debugBatSrc, path.join(outDir, "giflow-debug.bat"));
}

console.log("[package-green] done →", outDir);

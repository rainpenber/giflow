#!/usr/bin/env node
/**
 * Ensure ~/.cargo/bin is on PATH before running Tauri CLI.
 * Git Bash / some Windows terminals often miss rustup's bin directory.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cargoBin = path.join(os.homedir(), ".cargo", "bin");
const cargoExe = path.join(cargoBin, process.platform === "win32" ? "cargo.exe" : "cargo");

if (fs.existsSync(cargoBin)) {
  const sep = path.delimiter;
  const parts = (process.env.PATH || "").split(sep).filter(Boolean);
  if (!parts.some((p) => path.resolve(p) === path.resolve(cargoBin))) {
    process.env.PATH = `${cargoBin}${sep}${process.env.PATH || ""}`;
  }
}

if (!fs.existsSync(cargoExe)) {
  console.error(
    `[giflow] cargo not found at ${cargoExe}\n` +
      `Install Rust from https://rustup.rs/ then reopen the terminal.`,
  );
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: node scripts/with-cargo.mjs <command> [...args]");
  process.exit(1);
}

const child = spawn(args[0], args.slice(1), {
  stdio: "inherit",
  shell: true,
  env: process.env,
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});

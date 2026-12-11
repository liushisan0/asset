import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();
const apiDir = path.join(root, "src", "app", "api");
const backupDir = path.join(root, ".api-mobile-backup");

function moveApiAside() {
  if (fs.existsSync(backupDir)) {
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
  if (fs.existsSync(apiDir)) {
    fs.renameSync(apiDir, backupDir);
  }
}

function restoreApi() {
  if (fs.existsSync(backupDir)) {
    if (fs.existsSync(apiDir)) {
      fs.rmSync(apiDir, { recursive: true, force: true });
    }
    fs.renameSync(backupDir, apiDir);
  }
}

let exitCode = 0;

try {
  console.log("[mobile-build] Stashing server-only API routes for static export...");
  moveApiAside();

  // Clean .next/types so deleted API route references don't fail Next typegen
  const nextTypes = path.join(root, ".next", "types");
  if (fs.existsSync(nextTypes)) {
    fs.rmSync(nextTypes, { recursive: true, force: true });
  }

  console.log("[mobile-build] Running static Next.js export -> out/ ...");
  execSync("npx next build", {
    stdio: "inherit",
    env: {
      ...process.env,
      CAPACITOR_BUILD: "true",
    },
  });
} catch (err) {
  console.error("[mobile-build] Static export failed:", err);
  exitCode = 1;
} finally {
  console.log("[mobile-build] Restoring server API routes...");
  restoreApi();
}

process.exit(exitCode);

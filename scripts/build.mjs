import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const RUNTIME_FILES = [
  'background.js',
  'content.js',
  'content.css',
  'widget-styles.js',
  'format-utils.js',
  'history.html',
  'history.css',
  'history.js',
  'popup.html',
  'popup.js',
  'options.html',
  'options.js',
  'pdf-viewer.html',
  'pdf-viewer.js',
  'pdf-viewer.css',
];

const RUNTIME_DIRS = ['vendor'];

const FIREFOX_GECKO_SETTINGS = {
  id: 'ai-human-translator@example.com',
  strict_min_version: '109.0',
};

/**
 * Parse CLI arguments (`--target chrome|firefox` or `--target=chrome|firefox`).
 */
function parseTargets(argv) {
  let requested = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--target' && argv[i + 1]) {
      requested = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--target=')) {
      requested = arg.slice('--target='.length);
    }
  }

  if (!requested) return ['chrome', 'firefox'];
  if (requested === 'chrome' || requested === 'firefox') return [requested];
  throw new Error(`Unsupported target "${requested}". Use "chrome" or "firefox".`);
}

/**
 * Build a target-specific manifest object from the root manifest.
 */
function createManifestForTarget(baseManifest, target) {
  const manifest = structuredClone(baseManifest);
  if (target === 'chrome') {
    manifest.background = { service_worker: 'background.js' };
    delete manifest.browser_specific_settings;
    return manifest;
  }

  manifest.background = { scripts: ['background.js'] };
  manifest.browser_specific_settings = {
    ...(manifest.browser_specific_settings || {}),
    gecko: { ...FIREFOX_GECKO_SETTINGS },
  };
  return manifest;
}

/**
 * Copy all extension runtime files and directories into targetDir.
 */
function copyRuntimeAssets(targetDir) {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const file of RUNTIME_FILES) {
    fs.copyFileSync(path.join(ROOT_DIR, file), path.join(targetDir, file));
  }

  for (const dir of RUNTIME_DIRS) {
    fs.cpSync(path.join(ROOT_DIR, dir), path.join(targetDir, dir), { recursive: true });
  }
}

/**
 * Create a zip archive with manifest.json at the archive root if `zip` is available.
 */
function packageZip(targetDir, zipPath) {
  fs.rmSync(zipPath, { force: true });
  const result = spawnSync('zip', ['-rq', zipPath, '.'], {
    cwd: targetDir,
    stdio: 'pipe',
    encoding: 'utf8',
  });

  if (result.error?.code === 'ENOENT') {
    console.warn(`[warn] "zip" command not found; skipped ${path.relative(ROOT_DIR, zipPath)}`);
    return;
  }
  if (result.status !== 0) {
    throw new Error(`zip failed for ${zipPath}: ${result.stderr || result.stdout}`);
  }
  console.log(`Packaged ${path.relative(ROOT_DIR, zipPath)}`);
}

function main() {
  const targets = parseTargets(process.argv.slice(2));
  const baseManifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'manifest.json'), 'utf8'));
  const version = baseManifest.version || '0.0.0';

  fs.mkdirSync(DIST_DIR, { recursive: true });

  for (const target of targets) {
    const targetDir = path.join(DIST_DIR, target);
    copyRuntimeAssets(targetDir);

    const manifest = createManifestForTarget(baseManifest, target);
    fs.writeFileSync(path.join(targetDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`Built ${path.relative(ROOT_DIR, targetDir)}/`);

    const zipName = `ai-human-translator-${target}-v${version}.zip`;
    packageZip(targetDir, path.join(DIST_DIR, zipName));
  }
}

main();

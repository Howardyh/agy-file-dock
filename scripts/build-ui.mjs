import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');

function parseArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return '';
}

async function loadEsbuild(extraModulesDir) {
  if (extraModulesDir) {
    const candidate = path.join(extraModulesDir, 'esbuild', 'lib', 'main.js');
    if (fs.existsSync(candidate)) {
      const modUrl = new URL(`file:///${candidate.replace(/\\/g, '/')}`).href;
      return import(modUrl);
    }
  }
  return import('esbuild');
}

async function main() {
  const extraModulesDir = parseArgValue('--modules');
  const outPath = parseArgValue('--out') || path.join(PLUGIN_ROOT, 'ui', 'file-card.html');

  const esbuildMod = await loadEsbuild(extraModulesDir);
  const esbuild = esbuildMod.default || esbuildMod;

  const entryFile = path.join(PLUGIN_ROOT, 'src', 'card-app.js');
  const cssFile = path.join(PLUGIN_ROOT, 'src', 'card-styles.css');
  const cssContent = fs.readFileSync(cssFile, 'utf8');

  const nodePaths = [];
  if (extraModulesDir) nodePaths.push(path.resolve(extraModulesDir));
  const localModules = path.join(PLUGIN_ROOT, 'node_modules');
  if (fs.existsSync(localModules)) nodePaths.push(localModules);

  const result = await esbuild.build({
    entryPoints: [entryFile],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    minify: true,
    nodePaths,
  });

  const bundledJs = result.outputFiles[0].text;
  // 防止内联脚本中出现 </script> 字面量提前闭合标签
  const safeInlineJs = bundledJs.replace(/<\/script>/gi, '<\\/script>');

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AGY File Dock</title>
  <style>${cssContent}</style>
</head>
<body>
  <div id="app"></div>
  <script>${safeInlineJs}</script>
</body>
</html>
`;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  const byteSize = Buffer.byteLength(html, 'utf8');
  console.log(`[build-ui] Built ${outPath} (${(byteSize / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error('[build-ui] Build failed:', err);
  process.exit(1);
});

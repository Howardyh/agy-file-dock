import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * 在 Windows / macOS 下直接调用默认关联程序可能触发代码或脚本执行的高危后缀集合。
 * 注意：Windows 默认将 `.js` 关联至 Windows Script Host (wscript.exe)，因此一并纳入二次确认保护。
 */
export const EXECUTABLE_EXTENSIONS = new Set([
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.wsh',
  '.scr',
  '.com',
  '.pif',
  '.hta',
  '.cpl',
  '.msc',
  '.reg',
  '.jar',
  '.app',
  '.command',
  '.sh',
]);

const KIND_EXTENSION_MAP = [
  ['markdown', new Set(['.md', '.mdx', '.markdown'])],
  ['document', new Set(['.pdf', '.doc', '.docx', '.txt', '.rtf', '.odt', '.epub', '.tex'])],
  ['spreadsheet', new Set(['.csv', '.tsv', '.xls', '.xlsx', '.ods', '.parquet'])],
  ['presentation', new Set(['.ppt', '.pptx', '.key', '.odp'])],
  ['image', new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.avif'])],
  ['media', new Set(['.mp4', '.webm', '.mov', '.mkv', '.mp3', '.wav', '.ogg', '.flac', '.m4a'])],
  ['data', new Set(['.json', '.jsonl', '.yaml', '.yml', '.toml', '.xml', '.ini', '.env', '.sql', '.db', '.sqlite', '.lock'])],
  ['archive', new Set(['.zip', '.7z', '.rar', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.zst'])],
  [
    'code',
    new Set([
      '.ts',
      '.tsx',
      '.jsx',
      '.mjs',
      '.cjs',
      '.py',
      '.go',
      '.rs',
      '.java',
      '.kt',
      '.c',
      '.cc',
      '.cpp',
      '.h',
      '.hpp',
      '.cs',
      '.html',
      '.htm',
      '.css',
      '.scss',
      '.less',
      '.vue',
      '.svelte',
      '.php',
      '.rb',
      '.swift',
      '.dart',
      '.lua',
      '.r',
    ]),
  ],
];

const AUX_PANE_NON_PREVIEWABLE_KINDS = new Set([
  'archive',
  'executable',
  'presentation',
]);

const AUX_PANE_BINARY_DOCS = new Set([
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ods',
  '.odt',
  '.parquet',
  '.db',
  '.sqlite',
]);

/**
 * 将各种输入格式（Windows 反斜杠、正斜杠、`file:///...` URI、`~` 主目录、首尾包裹引号）
 * 统一清洗并规范化为目标平台原生绝对路径。
 *
 * @param {string} rawPath
 * @param {{ platform?: string, cwd?: string, homeDir?: string }} [options]
 * @returns {string}
 */
export function normalizeLocalPath(
  rawPath,
  { platform = process.platform, cwd = process.cwd(), homeDir = os.homedir() } = {},
) {
  if (typeof rawPath !== 'string') {
    throw new TypeError('路径必须为非空字符串');
  }
  let cleaned = rawPath.trim();
  if (!cleaned) {
    throw new Error('路径不能为空');
  }
  if (cleaned.includes('\0') || cleaned.includes('\r') || cleaned.includes('\n')) {
    throw new Error('路径包含非法控制字符');
  }

  // 剥离对称包裹引号
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"') && cleaned.length >= 2) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'") && cleaned.length >= 2)
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // 解析 file:// URI
  if (/^file:\/\//i.test(cleaned)) {
    try {
      cleaned = fileURLToPath(cleaned);
    } catch {
      // 兼容非标准 file://C:/path 写法
      let fallback = cleaned.replace(/^file:\/\/\/?/i, '');
      try {
        fallback = decodeURIComponent(fallback);
      } catch {
        // 保留原样
      }
      if (platform === 'win32' && /^\/[a-zA-Z]:/.test(fallback)) {
        fallback = fallback.slice(1);
      }
      cleaned = fallback;
    }
  }

  // 展开 ~ 为用户主目录
  if (cleaned === '~') {
    cleaned = homeDir;
  } else if (cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    cleaned = platform === 'win32'
      ? path.win32.join(homeDir, cleaned.slice(2))
      : path.posix.join(homeDir, cleaned.slice(2));
  }

  if (platform === 'win32') {
    if (cleaned.includes('"')) {
      throw new Error('Windows 路径不能包含双引号字符');
    }
    const resolved = path.win32.normalize(path.win32.resolve(cwd, cleaned));
    // 保留盘符根 C:\，去除普通目录末尾反斜杠
    if (resolved.length > 3 && resolved.endsWith('\\') && !resolved.startsWith('\\\\')) {
      return resolved.replace(/\\+$/, '');
    }
    return resolved;
  }

  const resolved = path.posix.normalize(path.posix.resolve(cwd, cleaned));
  if (resolved.length > 1 && resolved.endsWith('/')) {
    return resolved.replace(/\/+$/, '');
  }
  return resolved;
}

/**
 * 将本地绝对路径转换为标准 RFC 8089 `file:///` URI。
 *
 * @param {string} absPath
 * @param {{ platform?: string }} [options]
 * @returns {string}
 */
export function toFileUri(absPath, { platform = process.platform } = {}) {
  if (platform === 'win32') {
    const normalized = absPath.replace(/\\/g, '/');
    const withLeadingSlash = normalized.startsWith('/') ? normalized : `/${normalized}`;
    const encoded = withLeadingSlash
      .split('/')
      .map((seg, idx) => (idx <= 1 && /^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
      .join('/');
    return `file://${encoded}`;
  }
  if (process.platform === platform) {
    return pathToFileURL(absPath).href;
  }
  const encoded = absPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `file://${encoded.startsWith('/') ? encoded : `/${encoded}`}`;
}

/**
 * 格式化字节体积。
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let unitIdx = 0;
  while (val >= 1024 && unitIdx < units.length - 1) {
    val /= 1024;
    unitIdx += 1;
  }
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[unitIdx]}`;
}

/**
 * 识别文件语义类型，用于前端图标和交互提示。
 *
 * @param {string} ext
 * @param {boolean} isDirectory
 * @returns {string}
 */
export function classifyFileKind(ext, isDirectory) {
  if (isDirectory) return 'folder';
  const lower = String(ext || '').toLowerCase();
  if (EXECUTABLE_EXTENSIONS.has(lower)) return 'executable';
  for (const [kind, set] of KIND_EXTENSION_MAP) {
    if (set.has(lower)) return kind;
  }
  return 'file';
}

/**
 * 判断文件是否适合在 Antigravity 右侧栏 (`fileView`) 直接内联预览。
 *
 * @param {string} ext
 * @param {boolean} isDirectory
 * @param {number} sizeBytes
 * @returns {boolean}
 */
export function isPreviewableInAuxPane(ext, isDirectory, sizeBytes = 0) {
  if (isDirectory) return false;
  if (sizeBytes > 15 * 1024 * 1024) return false;
  const lower = String(ext || '').toLowerCase();
  const kind = classifyFileKind(lower, false);
  if (AUX_PANE_NON_PREVIEWABLE_KINDS.has(kind)) return false;
  if (AUX_PANE_BINARY_DOCS.has(lower)) return false;
  return true;
}

/**
 * 计算多个文件/目录条目的最长公共父目录。
 *
 * @param {Array<{ path: string, parentDir: string, isDirectory?: boolean }>} entries
 * @param {{ platform?: string }} [options]
 * @returns {string}
 */
export function computeCommonDirectory(entries, { platform = process.platform } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return '';
  const pathMod = platform === 'win32' ? path.win32 : path.posix;
  const sep = pathMod.sep;
  const dirs = entries
    .map((item) => (item.isDirectory ? item.path : item.parentDir))
    .filter(Boolean);
  if (dirs.length === 0) return '';
  if (dirs.length === 1) return dirs[0];

  const splitDirs = dirs.map((d) => d.split(sep));
  const first = splitDirs[0];
  const commonParts = [];

  for (let i = 0; i < first.length; i += 1) {
    const part = first[i];
    const partComp = platform === 'win32' ? part.toLowerCase() : part;
    const allMatch = splitDirs.every((arr) => {
      if (i >= arr.length) return false;
      const candidate = platform === 'win32' ? arr[i].toLowerCase() : arr[i];
      return candidate === partComp;
    });
    if (!allMatch) break;
    commonParts.push(part);
  }

  if (commonParts.length === 0) {
    return dirs[0];
  }
  if (platform === 'win32' && commonParts.length === 1 && /^[a-zA-Z]:$/.test(commonParts[0])) {
    return `${commonParts[0]}\\`;
  }
  if (platform !== 'win32' && commonParts.length === 1 && commonParts[0] === '') {
    return '/';
  }
  return commonParts.join(sep);
}

/**
 * 批量采集输出文件的元数据信息。
 *
 * @param {string[]} rawPaths
 * @param {{
 *   title?: string,
 *   platform?: string,
 *   cwd?: string,
 *   statSyncFn?: typeof fs.statSync,
 *   existsSyncFn?: typeof fs.existsSync
 * }} [options]
 */
export function inspectFiles(
  rawPaths,
  {
    title = '输出文件',
    platform = process.platform,
    cwd = process.cwd(),
    statSyncFn = fs.statSync,
    existsSyncFn = fs.existsSync,
  } = {},
) {
  const pathMod = platform === 'win32' ? path.win32 : path.posix;
  const list = Array.isArray(rawPaths) ? rawPaths : [];
  const seen = new Set();
  const files = [];
  let totalBytes = 0;

  for (const raw of list) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    let normalized;
    try {
      normalized = normalizeLocalPath(raw, { platform, cwd });
    } catch (err) {
      files.push({
        path: String(raw),
        name: String(raw),
        parentDir: '',
        uri: '',
        ext: '',
        kind: 'file',
        exists: false,
        parentExists: false,
        isDirectory: false,
        isExecutable: false,
        previewable: false,
        sizeBytes: 0,
        sizeFormatted: '—',
        modifiedAt: '',
        error: err.message,
      });
      continue;
    }

    const dedupeKey = platform === 'win32' ? normalized.toLowerCase() : normalized;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const name = pathMod.basename(normalized) || normalized;
    const parentDir = pathMod.dirname(normalized);
    const ext = pathMod.extname(name).toLowerCase();
    const uri = toFileUri(normalized, { platform });

    let stat = null;
    try {
      stat = statSyncFn(normalized);
    } catch {
      stat = null;
    }

    if (!stat) {
      let parentExists = false;
      try {
        parentExists = Boolean(parentDir && existsSyncFn(parentDir));
      } catch {
        parentExists = false;
      }
      files.push({
        path: normalized,
        name,
        parentDir,
        uri,
        ext,
        kind: classifyFileKind(ext, false),
        exists: false,
        parentExists,
        isDirectory: false,
        isExecutable: EXECUTABLE_EXTENSIONS.has(ext),
        previewable: false,
        sizeBytes: 0,
        sizeFormatted: '未找到',
        modifiedAt: '',
        error: '文件不存在或已被移动',
      });
      continue;
    }

    const isDirectory = stat.isDirectory();
    const sizeBytes = isDirectory ? 0 : Number(stat.size || 0);
    if (!isDirectory) {
      totalBytes += sizeBytes;
    }
    const kind = classifyFileKind(ext, isDirectory);
    const isExecutable = !isDirectory && EXECUTABLE_EXTENSIONS.has(ext);

    files.push({
      path: normalized,
      name,
      parentDir,
      uri,
      ext,
      kind,
      exists: true,
      parentExists: true,
      isDirectory,
      isExecutable,
      previewable: isPreviewableInAuxPane(ext, isDirectory, sizeBytes),
      sizeBytes,
      sizeFormatted: isDirectory ? '文件夹' : formatBytes(sizeBytes),
      modifiedAt: stat.mtime instanceof Date ? stat.mtime.toISOString() : '',
    });
  }

  const commonDir = computeCommonDirectory(files, { platform });
  const commonDirUri = commonDir ? toFileUri(commonDir, { platform }) : '';

  return {
    title: String(title || '输出文件').trim() || '输出文件',
    commonDir,
    commonDirUri,
    fileCount: files.length,
    existingCount: files.filter((f) => f.exists).length,
    totalBytes,
    totalSizeFormatted: formatBytes(totalBytes),
    generatedAt: new Date().toISOString(),
    files,
  };
}

/**
 * 在操作系统文件管理器中定位并高亮选中目标文件（若目标本身是目录则直接打开进入该目录）。
 *
 * 针对 Windows `explorer.exe /select,"C:\..."` 的特殊命令行解析机制：
 * 1. 强制规范化为纯反斜杠路径；
 * 2. 必须启用 `windowsVerbatimArguments: true`，避免 Node 自动包裹外层引号导致回退打开 `C:\`。
 */
export function revealInFileManager(
  rawPath,
  {
    platform = process.platform,
    cwd = process.cwd(),
    spawnFn = spawn,
    statSyncFn = fs.statSync,
    existsSyncFn = fs.existsSync,
  } = {},
) {
  const absPath = normalizeLocalPath(rawPath, { platform, cwd });
  const pathMod = platform === 'win32' ? path.win32 : path.posix;
  const parentDir = pathMod.dirname(absPath);

  let stat = null;
  try {
    stat = statSyncFn(absPath);
  } catch {
    stat = null;
  }

  if (!stat) {
    const parentExists = Boolean(parentDir && existsSyncFn(parentDir));
    return {
      ok: false,
      exists: false,
      parentExists,
      path: absPath,
      parentDir,
      message: parentExists
        ? `目标文件不存在：${absPath}（可点击打开其所在上层目录）`
        : `路径不存在：${absPath}`,
    };
  }

  const isDirectory = stat.isDirectory();

  if (platform === 'win32') {
    const args = isDirectory ? [`"${absPath}"`] : [`/select,"${absPath}"`];
    const child = spawnFn('explorer.exe', args, {
      windowsVerbatimArguments: true,
      detached: true,
      stdio: 'ignore',
    });
    child.on?.('error', () => {});
    child.unref?.();
    return {
      ok: true,
      action: isDirectory ? 'open_directory' : 'reveal_file',
      path: absPath,
      message: isDirectory ? '已在资源管理器中打开文件夹' : '已在资源管理器中定位并选中文件',
    };
  }

  if (platform === 'darwin') {
    const args = isDirectory ? [absPath] : ['-R', absPath];
    const child = spawnFn('open', args, {
      detached: true,
      stdio: 'ignore',
    });
    child.on?.('error', () => {});
    child.unref?.();
    return {
      ok: true,
      action: isDirectory ? 'open_directory' : 'reveal_file',
      path: absPath,
      message: '已在 Finder 中定位',
    };
  }

  const targetDir = isDirectory ? absPath : parentDir;
  const child = spawnFn('xdg-open', [targetDir], {
    detached: true,
    stdio: 'ignore',
  });
  child.on?.('error', () => {});
  child.unref?.();
  return {
    ok: true,
    action: 'open_directory',
    path: targetDir,
    message: '已打开所在目录',
  };
}

/**
 * 直接在操作系统文件管理器中打开指定文件夹（不带 `/select` 父级停留）。
 */
export function openDirectoryInFileManager(
  rawPath,
  {
    platform = process.platform,
    cwd = process.cwd(),
    spawnFn = spawn,
    statSyncFn = fs.statSync,
  } = {},
) {
  const absPath = normalizeLocalPath(rawPath, { platform, cwd });
  const pathMod = platform === 'win32' ? path.win32 : path.posix;

  let stat = null;
  try {
    stat = statSyncFn(absPath);
  } catch {
    stat = null;
  }

  if (!stat) {
    return {
      ok: false,
      exists: false,
      path: absPath,
      message: `目录不存在：${absPath}`,
    };
  }

  const targetDir = stat.isDirectory() ? absPath : pathMod.dirname(absPath);

  if (platform === 'win32') {
    const child = spawnFn('explorer.exe', [`"${targetDir}"`], {
      windowsVerbatimArguments: true,
      detached: true,
      stdio: 'ignore',
    });
    child.on?.('error', () => {});
    child.unref?.();
  } else if (platform === 'darwin') {
    const child = spawnFn('open', [targetDir], { detached: true, stdio: 'ignore' });
    child.on?.('error', () => {});
    child.unref?.();
  } else {
    const child = spawnFn('xdg-open', [targetDir], { detached: true, stdio: 'ignore' });
    child.on?.('error', () => {});
    child.unref?.();
  }

  return {
    ok: true,
    action: 'open_folder',
    path: targetDir,
    message: '已打开输出文件夹',
  };
}

/**
 * 使用操作系统默认关联应用打开文件。
 *
 * 安全设计：
 * 1. 对 `.exe` / `.bat` / `.ps1` / `.js` 等高危可执行后缀默认拦截，要求前端二次确认（`allowExecutable: true`）；
 * 2. Windows 下通过环境变量 `$env:AGY_FILE_DOCK_TARGET` + `Invoke-Item -LiteralPath` 打开，
 *    完全免疫空格、中文、方括号 `[]`、`&`、`|`、`$()` 等任何命令注入或通配符误解析问题。
 */
export function openWithDefaultApp(
  rawPath,
  {
    allowExecutable = false,
    platform = process.platform,
    cwd = process.cwd(),
    spawnFn = spawn,
    statSyncFn = fs.statSync,
  } = {},
) {
  const absPath = normalizeLocalPath(rawPath, { platform, cwd });
  const pathMod = platform === 'win32' ? path.win32 : path.posix;

  let stat = null;
  try {
    stat = statSyncFn(absPath);
  } catch {
    stat = null;
  }

  if (!stat) {
    return {
      ok: false,
      exists: false,
      path: absPath,
      message: `文件不存在或已被移动：${absPath}`,
    };
  }

  if (stat.isDirectory()) {
    return openDirectoryInFileManager(absPath, { platform, cwd, spawnFn, statSyncFn });
  }

  const ext = pathMod.extname(absPath).toLowerCase();
  if (EXECUTABLE_EXTENSIONS.has(ext) && !allowExecutable) {
    return {
      ok: false,
      requiresConfirm: true,
      path: absPath,
      ext,
      message: `安全提示：${pathMod.basename(absPath)} (${ext}) 属于可执行程序或脚本，直接打开可能触发运行。请确认是否继续，或改点「所在位置」。`,
    };
  }

  if (platform === 'win32') {
    const child = spawnFn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        'Invoke-Item -LiteralPath $env:AGY_FILE_DOCK_TARGET',
      ],
      {
        env: {
          ...process.env,
          AGY_FILE_DOCK_TARGET: absPath,
        },
        windowsHide: true,
        detached: true,
        stdio: 'ignore',
      },
    );
    child.on?.('error', () => {});
    child.unref?.();
  } else if (platform === 'darwin') {
    const child = spawnFn('open', [absPath], { detached: true, stdio: 'ignore' });
    child.on?.('error', () => {});
    child.unref?.();
  } else {
    const child = spawnFn('xdg-open', [absPath], { detached: true, stdio: 'ignore' });
    child.on?.('error', () => {});
    child.unref?.();
  }

  return {
    ok: true,
    action: 'open_file',
    path: absPath,
    message: '已调用系统默认应用打开文件',
  };
}

/**
 * 将文本写入操作系统剪贴板（作为沙盒 iframe Clipboard API 被限制时的可靠服务端兜底）。
 */
export function copyTextToSystemClipboard(
  text,
  { platform = process.platform, spawnSyncFn = spawnSync } = {},
) {
  const value = String(text ?? '');
  if (!value) {
    return { ok: false, message: '复制内容不能为空' };
  }

  if (platform === 'win32') {
    const res = spawnSyncFn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        'Set-Clipboard -Value $env:AGY_FILE_DOCK_CLIP',
      ],
      {
        env: {
          ...process.env,
          AGY_FILE_DOCK_CLIP: value,
        },
        windowsHide: true,
        timeout: 5000,
      },
    );
    if (res.error || (typeof res.status === 'number' && res.status !== 0)) {
      return { ok: false, message: '写入系统剪贴板失败' };
    }
    return { ok: true, message: '已复制到系统剪贴板' };
  }

  if (platform === 'darwin') {
    const res = spawnSyncFn('pbcopy', [], { input: value, encoding: 'utf8', timeout: 3000 });
    if (res.error || res.status !== 0) {
      return { ok: false, message: '写入剪贴板失败' };
    }
    return { ok: true, message: '已复制到剪贴板' };
  }

  const res = spawnSyncFn('xclip', ['-selection', 'clipboard'], {
    input: value,
    encoding: 'utf8',
    timeout: 3000,
  });
  if (res.error || res.status !== 0) {
    return { ok: false, message: '写入剪贴板失败' };
  }
  return { ok: true, message: '已复制到剪贴板' };
}

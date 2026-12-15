import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod/v4';

const TogglePaneResultSchema = z
  .object({
    isError: z.boolean().optional(),
  })
  .passthrough();

const uiState = {
  title: '输出文件',
  commonDir: '',
  commonDirUri: '',
  fileCount: 0,
  totalBytes: 0,
  totalSizeFormatted: '',
  files: [],
  rawInputPaths: [],
  loading: true,
  confirmingPath: '',
  copiedToken: '',
  statusText: '',
  statusOk: true,
};

let copiedResetTimer = null;
let statusResetTimer = null;

function createSvg(childrenMarkup) {
  return `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${childrenMarkup}</svg>`;
}

const GLYPHS = {
  dock: createSvg('<rect x="2.5" y="4" width="15" height="12.5" rx="2.5"/><line x1="2.5" y1="8" x2="17.5" y2="8"/><circle cx="5.5" cy="6" r="0.7" fill="currentColor"/>'),
  folder: createSvg('<polygon points="2.5,5.5 7.5,5.5 9.2,7.3 17.5,7.3 17.5,15.5 2.5,15.5"/>'),
  markdown: createSvg('<rect x="3" y="3.5" width="14" height="13" rx="2"/><polyline points="6,12.5 6,7.5 8.5,10.2 11,7.5 11,12.5"/><polyline points="14,7.8 14,12.5"/><polyline points="12.6,11 14,12.5 15.4,11"/>'),
  spreadsheet: createSvg('<rect x="3" y="3.5" width="14" height="13" rx="2"/><line x1="3" y1="8" x2="17" y2="8"/><line x1="3" y1="12" x2="17" y2="12"/><line x1="8.5" y1="3.5" x2="8.5" y2="16.5"/>'),
  document: createSvg('<rect x="4" y="2.8" width="12" height="14.4" rx="2"/><line x1="7" y1="7" x2="13" y2="7"/><line x1="7" y1="10" x2="13" y2="10"/><line x1="7" y1="13" x2="10.8" y2="13"/>'),
  image: createSvg('<rect x="3" y="3.5" width="14" height="13" rx="2"/><circle cx="7.2" cy="7.5" r="1.4"/><polyline points="3.6,14.5 8.4,10.2 11.6,13 13.8,11 16.5,14.2"/>'),
  code: createSvg('<polyline points="7.2,6.5 3.5,10 7.2,13.5"/><polyline points="12.8,6.5 16.5,10 12.8,13.5"/><line x1="11" y1="5.2" x2="9" y2="14.8"/>'),
  data: createSvg('<ellipse cx="10" cy="5.5" rx="6" ry="2.2"/><line x1="4" y1="5.5" x2="4" y2="14.5"/><line x1="16" y1="5.5" x2="16" y2="14.5"/><ellipse cx="10" cy="14.5" rx="6" ry="2.2"/>'),
  archive: createSvg('<rect x="3.2" y="4" width="13.6" height="12.5" rx="2"/><line x1="10" y1="4" x2="10" y2="12.5"/><rect x="8.6" y="11.5" width="2.8" height="2.8" rx="0.6"/>'),
  executable: createSvg('<rect x="2.8" y="3.8" width="14.4" height="12.4" rx="2.2"/><polyline points="6.2,8 8.8,10.2 6.2,12.4"/><line x1="10.4" y1="12.4" x2="13.8" y2="12.4"/>'),
  media: createSvg('<rect x="3" y="3.8" width="14" height="12.4" rx="2.2"/><polygon points="8.2,7.2 13.4,10 8.2,12.8" fill="currentColor"/>'),
  file: createSvg('<rect x="4.2" y="2.8" width="11.6" height="14.4" rx="2"/><line x1="7.2" y1="8.5" x2="12.8" y2="8.5"/><line x1="7.2" y1="11.8" x2="11.2" y2="11.8"/>'),
  launch: createSvg('<polyline points="11.2,4.2 15.8,4.2 15.8,8.8"/><line x1="9" y1="11" x2="15.6" y2="4.4"/><polyline points="14.5,11.5 14.5,15.5 4.5,15.5 4.5,5.5 8.5,5.5"/>'),
  locate: createSvg('<circle cx="10" cy="10" r="5.2"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/><line x1="10" y1="2.4" x2="10" y2="4.8"/><line x1="10" y1="15.2" x2="10" y2="17.6"/><line x1="2.4" y1="10" x2="4.8" y2="10"/><line x1="15.2" y1="10" x2="17.6" y2="10"/>'),
  pane: createSvg('<rect x="2.8" y="3.8" width="14.4" height="12.4" rx="2"/><line x1="11.8" y1="3.8" x2="11.8" y2="16.2"/>'),
  copy: createSvg('<rect x="6.8" y="6.8" width="9.4" height="9.4" rx="1.8"/><polyline points="4.2,13.2 3.5,13.2 3.5,3.8 12.8,3.8 12.8,4.6"/>'),
  check: createSvg('<polyline points="4.2,10.5 8.2,14.4 15.8,6.2"/>'),
  refresh: createSvg('<polyline points="15.8,4.8 15.8,8.6 12,8.6"/><circle cx="10" cy="10.2" r="5.6" stroke-dasharray="26 8"/>'),
};

function glyphForKind(kind) {
  return GLYPHS[kind] || GLYPHS.file;
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function flashStatus(message, ok = true) {
  clearTimeout(statusResetTimer);
  uiState.statusText = message;
  uiState.statusOk = ok;
  renderView();
  statusResetTimer = setTimeout(() => {
    uiState.statusText = '';
    renderView();
  }, 3600);
}

function flashCopied(token) {
  clearTimeout(copiedResetTimer);
  uiState.copiedToken = token;
  renderView();
  copiedResetTimer = setTimeout(() => {
    uiState.copiedToken = '';
    renderView();
  }, 1800);
}

function parseServerToolPayload(result) {
  if (!result) return null;
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const textItem = Array.isArray(result.content)
    ? result.content.find((block) => block && block.type === 'text' && typeof block.text === 'string')
    : null;
  if (textItem) {
    try {
      return JSON.parse(textItem.text);
    } catch {
      return { ok: !result.isError, message: textItem.text };
    }
  }
  return null;
}

function applySnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return;
  uiState.title = snapshot.title || '输出文件';
  uiState.commonDir = snapshot.commonDir || '';
  uiState.commonDirUri = snapshot.commonDirUri || '';
  uiState.files = Array.isArray(snapshot.files) ? snapshot.files : [];
  uiState.fileCount = Number(snapshot.fileCount ?? uiState.files.length);
  uiState.totalBytes = Number(snapshot.totalBytes || 0);
  uiState.totalSizeFormatted = snapshot.totalSizeFormatted || '';
  uiState.rawInputPaths = uiState.files.map((item) => item.path).filter(Boolean);
  uiState.loading = false;
  renderView();
}

const app = new App(
  { name: 'AGY File Dock', version: '1.0.0' },
  {},
  { autoResize: true },
);

function syncHostTheme(ctx) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  if (ctx.styles?.css?.fonts) {
    applyHostFonts(ctx.styles.css.fonts);
  }
}

async function copyTextSafe(text, token, label = '路径') {
  if (!text) return;
  let done = false;

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      done = false;
    }
  }

  if (!done) {
    try {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', 'readonly');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      helper.style.pointerEvents = 'none';
      document.body.appendChild(helper);
      helper.select();
      done = document.execCommand('copy');
      document.body.removeChild(helper);
    } catch {
      done = false;
    }
  }

  if (!done) {
    try {
      const serverRes = await app.callServerTool({
        name: 'app_copy_text',
        arguments: { text },
      });
      const parsed = parseServerToolPayload(serverRes);
      done = Boolean(parsed?.ok);
    } catch {
      done = false;
    }
  }

  if (done) {
    flashCopied(token);
    flashStatus(`已复制${label}`, true);
  } else {
    flashStatus('复制失败，请手动选择复制', false);
  }
}

async function triggerOpenFile(targetPath, allowExecutable = false) {
  if (!targetPath) return;
  try {
    const res = await app.callServerTool({
      name: 'app_open_file',
      arguments: {
        path: targetPath,
        allowExecutable: Boolean(allowExecutable),
      },
    });
    const payload = parseServerToolPayload(res);
    if (payload?.requiresConfirm) {
      uiState.confirmingPath = targetPath;
      renderView();
      return;
    }
    uiState.confirmingPath = '';
    if (payload?.ok) {
      flashStatus(payload.message || '已使用系统默认应用打开', true);
    } else {
      flashStatus(payload?.message || '打开文件失败', false);
    }
    renderView();
  } catch (err) {
    flashStatus(`打开失败：${err?.message || err}`, false);
  }
}

async function triggerRevealFile(targetPath, fallbackParentDir = '') {
  if (!targetPath) return;
  try {
    const res = await app.callServerTool({
      name: 'app_reveal_file',
      arguments: { path: targetPath },
    });
    const payload = parseServerToolPayload(res);
    if (payload?.ok) {
      uiState.confirmingPath = '';
      flashStatus(payload.message || '已在资源管理器中定位', true);
      renderView();
      return;
    }
    if (payload?.parentExists && (payload.parentDir || fallbackParentDir)) {
      await triggerOpenFolder(payload.parentDir || fallbackParentDir);
      return;
    }
    flashStatus(payload?.message || '无法定位该文件路径', false);
  } catch (err) {
    flashStatus(`定位失败：${err?.message || err}`, false);
  }
}

async function triggerOpenFolder(folderPath) {
  if (!folderPath) return;
  try {
    const res = await app.callServerTool({
      name: 'app_open_folder',
      arguments: { path: folderPath },
    });
    const payload = parseServerToolPayload(res);
    if (payload?.ok) {
      flashStatus(payload.message || '已打开文件夹', true);
    } else {
      flashStatus(payload?.message || '打开文件夹失败', false);
    }
  } catch (err) {
    flashStatus(`打开文件夹失败：${err?.message || err}`, false);
  }
}

async function triggerAuxPanePreview(fileItem) {
  if (!fileItem?.uri) return;
  try {
    const result = await app.request(
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: {
          tabType: 'fileView',
          uri: fileItem.uri,
        },
      },
      TogglePaneResultSchema,
    );
    if (result?.isError) {
      flashStatus('当前视图不支持侧栏预览，请点击「打开」使用默认程序查看', false);
    } else {
      flashStatus(`已在右侧面板打开 ${fileItem.name}`, true);
    }
  } catch {
    flashStatus('当前环境不支持侧栏预览，请点击「打开」查看', false);
  }
}

async function triggerRefreshFiles() {
  const paths = uiState.rawInputPaths.length > 0
    ? uiState.rawInputPaths
    : uiState.files.map((item) => item.path).filter(Boolean);
  if (paths.length === 0) return;
  try {
    const res = await app.callServerTool({
      name: 'app_inspect_files',
      arguments: {
        paths,
        title: uiState.title,
      },
    });
    const snapshot = parseServerToolPayload(res);
    if (snapshot && Array.isArray(snapshot.files)) {
      applySnapshot(snapshot);
      flashStatus('已刷新文件状态', true);
    }
  } catch (err) {
    flashStatus(`刷新失败：${err?.message || err}`, false);
  }
}

function renderFileRow(item, idx) {
  const copyToken = `file:${idx}`;
  const isCopied = uiState.copiedToken === copyToken;
  const isConfirming = uiState.confirmingPath === item.path;
  const openLabel = item.isDirectory ? '进入目录' : '打开';
  const revealDisabled = !item.exists && !item.parentExists;
  const openDisabled = !item.exists;

  const badges = [];
  if (!item.exists) {
    badges.push('<span class="tag-pill tag-danger">未找到</span>');
  } else if (item.isExecutable) {
    badges.push('<span class="tag-pill tag-warn">可执行/脚本</span>');
  }

  const previewBtnHtml = !item.isDirectory
    ? `<button type="button" class="btn" data-action="preview" data-idx="${idx}" ${
        !item.exists ? 'disabled' : ''
      } title="${
        item.previewable
          ? '在 Antigravity 右侧面板中预览文件内容'
          : '二进制或复合格式可能不支持侧栏文本预览，建议点击「打开」'
      }">${GLYPHS.pane}<span>预览</span></button>`
    : '';

  const confirmHtml = isConfirming
    ? `<div class="confirm-bar" role="alert">
        <span>该文件 (${escapeHtml(item.ext || '脚本')}) 可能会在系统中直接执行，确认使用默认关联程序打开吗？</span>
        <div class="confirm-actions">
          <button type="button" class="btn btn-warn" data-action="confirm-open" data-idx="${idx}">确认打开</button>
          <button type="button" class="btn" data-action="reveal" data-idx="${idx}">改为打开所在位置</button>
          <button type="button" class="btn btn-subtle" data-action="cancel-confirm">取消</button>
        </div>
      </div>`
    : '';

  return `<div class="file-item">
    <div class="file-row">
      <div class="file-main">
        <div class="file-icon-box kind-${escapeHtml(item.kind || 'file')}">
          ${glyphForKind(item.kind)}
        </div>
        <div class="file-meta">
          <div class="file-name-line">
            <span class="file-name ${!item.exists ? 'is-missing' : ''}" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
            ${badges.join('')}
            <span class="file-size">${escapeHtml(item.sizeFormatted || '')}</span>
          </div>
          <button type="button" class="file-path-btn" data-action="copy-file" data-idx="${idx}" title="点击复制完整路径：${escapeHtml(item.path)}">
            ${escapeHtml(item.path)}
          </button>
        </div>
      </div>
      <div class="file-actions">
        <button type="button" class="btn btn-primary" data-action="open" data-idx="${idx}" ${
          openDisabled ? 'disabled' : ''
        } title="使用操作系统默认关联应用打开">${GLYPHS.launch}<span>${openLabel}</span></button>
        <button type="button" class="btn" data-action="reveal" data-idx="${idx}" ${
          revealDisabled ? 'disabled' : ''
        } title="打开所在文件夹并在资源管理器中高亮选中">${GLYPHS.locate}<span>所在位置</span></button>
        ${previewBtnHtml}
        <button type="button" class="btn btn-icon ${isCopied ? 'btn-copied' : ''}" data-action="copy-file" data-idx="${idx}" aria-label="复制文件完整路径" title="复制完整文件路径">
          ${isCopied ? GLYPHS.check : GLYPHS.copy}
        </button>
      </div>
    </div>
    ${confirmHtml}
  </div>`;
}

function renderView() {
  const root = document.getElementById('app');
  if (!root) return;

  const dirCopied = uiState.copiedToken === 'common-dir';
  const countText = `${uiState.files.length} 项`;
  const showTotalSize = uiState.totalBytes > 0 && uiState.totalSizeFormatted;

  const headerDirActions = uiState.commonDir
    ? `<button type="button" class="btn btn-subtle" data-action="open-common-dir" title="在资源管理器中直接打开输出文件夹：${escapeHtml(uiState.commonDir)}">
        ${GLYPHS.folder}<span>打开输出目录</span>
      </button>
      <button type="button" class="btn btn-subtle ${dirCopied ? 'btn-copied' : ''}" data-action="copy-common-dir" title="复制输出文件夹完整反斜杠路径">
        ${dirCopied ? GLYPHS.check : GLYPHS.copy}<span>${dirCopied ? '已复制目录' : '复制目录路径'}</span>
      </button>`
    : '';

  let bodyHtml = '';
  if (uiState.loading && uiState.files.length === 0) {
    bodyHtml = '<div class="empty-state">正在读取输出文件信息…</div>';
  } else if (uiState.files.length === 0) {
    bodyHtml = '<div class="empty-state">暂无可展示的输出文件</div>';
  } else {
    bodyHtml = `<div class="file-list">${uiState.files.map((item, i) => renderFileRow(item, i)).join('')}</div>`;
  }

  const showFooter = Boolean(uiState.commonDir || uiState.statusText);
  const footerHtml = showFooter
    ? `<div class="dock-footer">
        <div class="footer-dir">
          ${
            uiState.commonDir
              ? `<span class="footer-dir-label">目录:</span><span class="footer-dir-path" title="${escapeHtml(uiState.commonDir)}">${escapeHtml(uiState.commonDir)}</span>`
              : ''
          }
        </div>
        ${
          uiState.statusText
            ? `<span class="status-msg ${uiState.statusOk ? 'is-ok' : 'is-err'}">${escapeHtml(uiState.statusText)}</span>`
            : ''
        }
      </div>`
    : '';

  root.innerHTML = `<section class="dock-card" aria-label="${escapeHtml(uiState.title)}">
    <header class="dock-header">
      <div class="dock-title-group">
        <span class="dock-title-icon">${GLYPHS.dock}</span>
        <span class="dock-title">${escapeHtml(uiState.title)}</span>
        <span class="dock-badge">${escapeHtml(countText)}</span>
        ${showTotalSize ? `<span class="dock-total-size">${escapeHtml(uiState.totalSizeFormatted)}</span>` : ''}
      </div>
      <div class="dock-header-actions">
        ${headerDirActions}
        <button type="button" class="btn btn-subtle btn-icon" data-action="refresh" aria-label="刷新文件状态" title="刷新文件存在状态与大小">
          ${GLYPHS.refresh}
        </button>
      </div>
    </header>
    ${bodyHtml}
    ${footerHtml}
  </section>`;
}

document.addEventListener('click', (event) => {
  const trigger = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!trigger || trigger.hasAttribute('disabled')) return;

  const action = trigger.getAttribute('data-action');
  const idxAttr = trigger.getAttribute('data-idx');
  const fileItem = idxAttr !== null ? uiState.files[Number.parseInt(idxAttr, 10)] : null;

  if (action === 'open' && fileItem) {
    triggerOpenFile(fileItem.path, false);
  } else if (action === 'confirm-open' && fileItem) {
    triggerOpenFile(fileItem.path, true);
  } else if (action === 'cancel-confirm') {
    uiState.confirmingPath = '';
    renderView();
  } else if (action === 'reveal' && fileItem) {
    triggerRevealFile(fileItem.path, fileItem.parentDir);
  } else if (action === 'preview' && fileItem) {
    triggerAuxPanePreview(fileItem);
  } else if (action === 'copy-file' && fileItem) {
    copyTextSafe(fileItem.path, `file:${idxAttr}`, `路径 ${fileItem.name}`);
  } else if (action === 'open-common-dir' && uiState.commonDir) {
    triggerOpenFolder(uiState.commonDir);
  } else if (action === 'copy-common-dir' && uiState.commonDir) {
    copyTextSafe(uiState.commonDir, 'common-dir', '输出目录路径');
  } else if (action === 'refresh') {
    triggerRefreshFiles();
  }
});

// 必须在 connect() 之前注册生命周期回调，避免漏掉初始化推送的通知
app.ontoolinput = ({ arguments: args }) => {
  if (!args) return;
  if (typeof args.title === 'string' && args.title.trim()) {
    uiState.title = args.title.trim();
  }
  const inputPaths = Array.isArray(args.paths) ? args.paths.filter(Boolean) : [];
  if (inputPaths.length > 0 && uiState.files.length === 0) {
    uiState.rawInputPaths = inputPaths;
    uiState.files = inputPaths.map((raw) => {
      const str = String(raw);
      const parts = str.split(/[/\\]/);
      const base = parts[parts.length - 1] || str;
      return {
        path: str,
        name: base,
        parentDir: '',
        uri: '',
        ext: '',
        kind: 'file',
        exists: true,
        parentExists: true,
        isDirectory: false,
        isExecutable: false,
        previewable: true,
        sizeBytes: 0,
        sizeFormatted: '读取中…',
      };
    });
    renderView();
  }
};

app.ontoolresult = (result) => {
  const payload = parseServerToolPayload(result);
  if (payload && Array.isArray(payload.files)) {
    applySnapshot(payload);
    return;
  }
  if (uiState.rawInputPaths.length > 0) {
    triggerRefreshFiles();
  } else {
    uiState.loading = false;
    renderView();
  }
};

app.onhostcontextchanged = (ctx) => {
  syncHostTheme(ctx);
};

renderView();

app
  .connect()
  .then(() => {
    syncHostTheme(app.getHostContext());
  })
  .catch((err) => {
    uiState.loading = false;
    flashStatus(`UI 桥接初始化异常：${err?.message || err}`, false);
  });

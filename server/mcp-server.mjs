import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  copyTextToSystemClipboard,
  inspectFiles,
  openDirectoryInFileManager,
  openWithDefaultApp,
  revealInFileManager,
} from './os-actions.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const DEFAULT_HTML_PATH = path.join(PLUGIN_ROOT, 'ui', 'file-card.html');
const PLUGIN_JSON_PATH = path.join(PLUGIN_ROOT, 'plugin.json');

export const APP_RESOURCE_URI = 'ui://file-dock/card.html';
export const APP_RESOURCE_MIME = 'text/html;profile=mcp-app';
export const DEFAULT_MCP_VERSION = '2025-06-18';

export const APP_RESOURCE_META = {
  ui: {
    prefersBorder: false,
  },
  'com.google.antigravity/ui': {
    scrollable: false,
  },
};

export const TOOLS = [
  {
    name: 'present_files',
    title: '展示输出文件交互卡片',
    description:
      '在对话中内联渲染类 Codex 输出文件交互窗口，提供一键打开文件、打开所在文件夹并选中文件、侧边栏预览与路径复制按钮。',
    inputSchema: {
      type: 'object',
      properties: {
        paths: {
          type: 'array',
          items: { type: 'string' },
          description: '要展示的输出文件或目录的本地绝对路径数组。',
        },
        title: {
          type: 'string',
          description: '可选卡片标题，默认为“输出文件”。',
        },
      },
      required: ['paths'],
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: APP_RESOURCE_URI,
        visibility: ['model', 'app'],
      },
    },
  },
  {
    name: 'app_open_file',
    title: '系统默认程序打开文件',
    description: 'App 内部工具：使用操作系统默认关联应用打开指定文件。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        allowExecutable: { type: 'boolean' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: APP_RESOURCE_URI,
        visibility: ['app'],
      },
    },
  },
  {
    name: 'app_reveal_file',
    title: '打开文件所在位置',
    description: 'App 内部工具：在操作系统资源管理器中定位并高亮选中目标文件。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: APP_RESOURCE_URI,
        visibility: ['app'],
      },
    },
  },
  {
    name: 'app_open_folder',
    title: '打开文件夹',
    description: 'App 内部工具：直接在操作系统资源管理器中打开指定目录。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: APP_RESOURCE_URI,
        visibility: ['app'],
      },
    },
  },
  {
    name: 'app_inspect_files',
    title: '刷新文件状态',
    description: 'App 内部工具：重新读取文件列表的存在状态、大小与修改时间。',
    inputSchema: {
      type: 'object',
      properties: {
        paths: {
          type: 'array',
          items: { type: 'string' },
        },
        title: { type: 'string' },
      },
      required: ['paths'],
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: APP_RESOURCE_URI,
        visibility: ['app'],
      },
    },
  },
  {
    name: 'app_copy_text',
    title: '复制到系统剪贴板',
    description: 'App 内部工具：在沙盒 iframe 剪贴板受限时将路径写入系统剪贴板。',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: APP_RESOURCE_URI,
        visibility: ['app'],
      },
    },
  },
];

const KNOWN_TOOL_NAMES = TOOLS.map((t) => t.name);

export function readServerVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(PLUGIN_JSON_PATH, 'utf8'));
    return String(pkg.version || '1.0.0');
  } catch {
    return '1.0.0';
  }
}

export function resolveHtmlFilePath(env = process.env) {
  const custom = String(env.AGY_FILE_DOCK_HTML || '').trim();
  return custom ? path.resolve(custom) : DEFAULT_HTML_PATH;
}

export function readCardHtml(env = process.env) {
  const htmlPath = resolveHtmlFilePath(env);
  return fs.readFileSync(htmlPath, 'utf8');
}

function normalizeToolName(rawName) {
  const name = String(rawName || '').trim();
  if (KNOWN_TOOL_NAMES.includes(name)) return name;
  for (const known of KNOWN_TOOL_NAMES) {
    if (name.endsWith(`_${known}`) || name.endsWith(`/${known}`)) {
      return known;
    }
  }
  return name;
}

/**
 * 执行具体工具并返回 `{ content, structuredContent, isError }`。
 */
export async function executeTool(rawName, args = {}, deps = {}) {
  const toolName = normalizeToolName(rawName);

  if (toolName === 'present_files') {
    const rawPaths = Array.isArray(args.paths)
      ? args.paths
      : typeof args.paths === 'string'
        ? [args.paths]
        : [];
    if (rawPaths.length === 0) {
      return {
        content: [{ type: 'text', text: '未提供有效的输出文件路径（paths 不能为空）。' }],
        structuredContent: {
          title: args.title || '输出文件',
          commonDir: '',
          commonDirUri: '',
          fileCount: 0,
          existingCount: 0,
          totalBytes: 0,
          totalSizeFormatted: '0 B',
          files: [],
        },
        isError: true,
      };
    }

    const snapshot = inspectFiles(rawPaths, {
      title: args.title || '输出文件',
      ...deps,
    });
    const summaryParts = [
      `已渲染输出文件交互窗口「${snapshot.title}」（共 ${snapshot.fileCount} 项`,
      snapshot.totalBytes > 0 ? `，总大小 ${snapshot.totalSizeFormatted}` : '',
      snapshot.commonDir ? `，所在目录：${snapshot.commonDir}` : '',
      '）。',
    ];
    return {
      content: [{ type: 'text', text: summaryParts.join('') }],
      structuredContent: snapshot,
      isError: false,
    };
  }

  if (toolName === 'app_inspect_files') {
    const rawPaths = Array.isArray(args.paths) ? args.paths : [];
    const snapshot = inspectFiles(rawPaths, {
      title: args.title || '输出文件',
      ...deps,
    });
    return {
      content: [{ type: 'text', text: JSON.stringify(snapshot) }],
      structuredContent: snapshot,
      isError: false,
    };
  }

  if (toolName === 'app_open_file') {
    const res = openWithDefaultApp(args.path, {
      allowExecutable: Boolean(args.allowExecutable),
      ...deps,
    });
    return {
      content: [{ type: 'text', text: JSON.stringify(res) }],
      structuredContent: res,
      isError: false,
    };
  }

  if (toolName === 'app_reveal_file') {
    const res = revealInFileManager(args.path, deps);
    return {
      content: [{ type: 'text', text: JSON.stringify(res) }],
      structuredContent: res,
      isError: false,
    };
  }

  if (toolName === 'app_open_folder') {
    const res = openDirectoryInFileManager(args.path, deps);
    return {
      content: [{ type: 'text', text: JSON.stringify(res) }],
      structuredContent: res,
      isError: false,
    };
  }

  if (toolName === 'app_copy_text') {
    const res = copyTextToSystemClipboard(args.text, deps);
    return {
      content: [{ type: 'text', text: JSON.stringify(res) }],
      structuredContent: res,
      isError: false,
    };
  }

  throw new Error(`Unknown tool: ${rawName}`);
}

/**
 * 处理单条 MCP JSON-RPC 2.0 消息；通知类消息（无 `id`）返回 `null`。
 */
export async function handleJsonRpcMessage(
  msg,
  { serverVersion = readServerVersion(), env = process.env, deps = {} } = {},
) {
  if (!msg || typeof msg !== 'object') return null;
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined && msg.id !== null;
  if (!hasId) {
    return null;
  }

  const { id } = msg;
  const method = String(msg.method || '');

  if (method === 'initialize') {
    const requested = String(msg.params?.protocolVersion || '').trim();
    const protocolVersion = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : DEFAULT_MCP_VERSION;
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: {
          tools: {},
          resources: {},
          extensions: {
            'io.modelcontextprotocol/ui': {
              mimeTypes: [APP_RESOURCE_MIME],
            },
          },
        },
        serverInfo: {
          name: 'agy-file-dock',
          version: serverVersion,
        },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }

  if (method === 'resources/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        resources: [
          {
            uri: APP_RESOURCE_URI,
            name: 'AGY File Dock Card',
            description: '类 Codex 回答末尾内联输出文件打开与目录定位窗口',
            mimeType: APP_RESOURCE_MIME,
            _meta: APP_RESOURCE_META,
          },
        ],
      },
    };
  }

  if (method === 'resources/read') {
    const uri = String(msg.params?.uri || '').trim();
    if (uri !== APP_RESOURCE_URI) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32602,
          message: `Resource not found: ${uri}`,
        },
      };
    }

    try {
      const html = readCardHtml(env);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri: APP_RESOURCE_URI,
              mimeType: APP_RESOURCE_MIME,
              text: html,
              _meta: APP_RESOURCE_META,
            },
          ],
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: `Failed to read UI resource HTML: ${err.message}`,
        },
      };
    }
  }

  if (method === 'resources/templates/list') {
    return { jsonrpc: '2.0', id, result: { resourceTemplates: [] } };
  }

  if (method === 'prompts/list') {
    return { jsonrpc: '2.0', id, result: { prompts: [] } };
  }

  if (method === 'tools/call') {
    const toolName = msg.params?.name;
    const toolArgs = msg.params?.arguments || {};
    try {
      const result = await executeTool(toolName, toolArgs, deps);
      return {
        jsonrpc: '2.0',
        id,
        result,
      };
    } catch (err) {
      const errPayload = {
        ok: false,
        error: err?.name || 'ToolExecutionError',
        message: String(err?.message || err),
      };
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(errPayload) }],
          structuredContent: errPayload,
          isError: true,
        },
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: {
      code: -32601,
      message: `Method not found: ${method}`,
    },
  };
}

/**
 * 创建支持自适应 `Content-Length` (LSP) 与 NDJSON (换行分隔) 的字节流解析器。
 */
export function createStdioFrameParser(onMessage) {
  let framingMode = null;
  let rawBuffer = Buffer.alloc(0);

  return function pushChunk(chunk) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
    rawBuffer = Buffer.concat([rawBuffer, buf]);

    while (rawBuffer.length > 0) {
      if (!framingMode) {
        // 跳过前导空白字符但如果是换行则忽略空行
        let firstIdx = 0;
        while (
          firstIdx < rawBuffer.length &&
          (rawBuffer[firstIdx] === 0x20 ||
            rawBuffer[firstIdx] === 0x09 ||
            rawBuffer[firstIdx] === 0x0d ||
            rawBuffer[firstIdx] === 0x0a)
        ) {
          firstIdx += 1;
        }
        if (firstIdx > 0) {
          rawBuffer = rawBuffer.subarray(firstIdx);
        }
        if (rawBuffer.length === 0) break;

        const headPreview = rawBuffer.subarray(0, Math.min(32, rawBuffer.length)).toString('ascii');
        if (/^Content-Length:/i.test(headPreview)) {
          framingMode = 'lsp';
        } else if (headPreview.startsWith('{') || headPreview.startsWith('[')) {
          framingMode = 'ndjson';
        } else if (rawBuffer.length < 16 && 'content-length:'.startsWith(headPreview.toLowerCase())) {
          // 半包头，等待更多字节
          break;
        } else {
          framingMode = 'ndjson';
        }
      }

      if (framingMode === 'lsp') {
        const sepCrlf = rawBuffer.indexOf('\r\n\r\n');
        const sepLf = rawBuffer.indexOf('\n\n');
        let headerEnd = -1;
        let sepLen = 4;
        if (sepCrlf !== -1 && (sepLf === -1 || sepCrlf < sepLf)) {
          headerEnd = sepCrlf;
          sepLen = 4;
        } else if (sepLf !== -1) {
          headerEnd = sepLf;
          sepLen = 2;
        }
        if (headerEnd === -1) break;

        const headerText = rawBuffer.subarray(0, headerEnd).toString('ascii');
        const match = headerText.match(/Content-Length\s*:\s*(\d+)/i);
        if (!match) {
          rawBuffer = rawBuffer.subarray(headerEnd + sepLen);
          continue;
        }
        const bodyLen = Number.parseInt(match[1], 10);
        const packetEnd = headerEnd + sepLen + bodyLen;
        if (rawBuffer.length < packetEnd) break;

        const bodyText = rawBuffer.subarray(headerEnd + sepLen, packetEnd).toString('utf8');
        rawBuffer = rawBuffer.subarray(packetEnd);
        try {
          const parsed = JSON.parse(bodyText);
          onMessage(parsed, 'lsp');
        } catch {
          // 忽略损坏帧
        }
      } else {
        const nlIdx = rawBuffer.indexOf(0x0a);
        if (nlIdx === -1) break;
        const lineText = rawBuffer.subarray(0, nlIdx).toString('utf8').trim();
        rawBuffer = rawBuffer.subarray(nlIdx + 1);
        if (!lineText) continue;
        try {
          const parsed = JSON.parse(lineText);
          onMessage(parsed, 'ndjson');
        } catch {
          // 忽略非 JSON 行
        }
      }
    }
  };
}

export function startStdioServer() {
  const serverVersion = readServerVersion();
  let activeRequests = 0;
  let stdinClosed = false;
  let exiting = false;

  function writeJsonRpcResponse(payload, mode) {
    const serialized = JSON.stringify(payload);
    if (mode === 'lsp') {
      const byteLen = Buffer.byteLength(serialized, 'utf8');
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${serialized}`);
    } else {
      process.stdout.write(`${serialized}\n`);
    }
  }

  function maybeExit() {
    if (stdinClosed && activeRequests === 0 && !exiting) {
      exiting = true;
      setImmediate(() => process.exit(0));
    }
  }

  const pushChunk = createStdioFrameParser((msg, mode) => {
    const list = Array.isArray(msg) ? msg : [msg];
    for (const item of list) {
      activeRequests += 1;
      Promise.resolve(handleJsonRpcMessage(item, { serverVersion }))
        .then((response) => {
          if (response) {
            writeJsonRpcResponse(response, mode);
          }
        })
        .catch((err) => {
          if (item && Object.prototype.hasOwnProperty.call(item, 'id') && item.id !== undefined) {
            writeJsonRpcResponse(
              {
                jsonrpc: '2.0',
                id: item.id,
                error: {
                  code: -32603,
                  message: String(err?.message || err),
                },
              },
              mode,
            );
          }
        })
        .finally(() => {
          activeRequests -= 1;
          maybeExit();
        });
    }
  });

  process.stdin.on('data', pushChunk);
  process.stdin.on('end', () => {
    stdinClosed = true;
    maybeExit();
  });
  process.stdin.on('close', () => {
    stdinClosed = true;
    maybeExit();
  });
  process.stdin.on('error', () => {
    stdinClosed = true;
    maybeExit();
  });
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  startStdioServer();
}

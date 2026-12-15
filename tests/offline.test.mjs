import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  classifyFileKind,
  computeCommonDirectory,
  formatBytes,
  inspectFiles,
  normalizeLocalPath,
  openDirectoryInFileManager,
  openWithDefaultApp,
  revealInFileManager,
  toFileUri,
} from '../server/os-actions.mjs';

import {
  APP_RESOURCE_MIME,
  APP_RESOURCE_URI,
  TOOLS,
  createStdioFrameParser,
  handleJsonRpcMessage,
} from '../server/mcp-server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ENTRY = path.resolve(__dirname, '..', 'server', 'mcp-server.mjs');
const HTML_PATH = path.resolve(__dirname, '..', 'ui', 'file-card.html');

test('normalizeLocalPath: Windows 路径、正斜杠、file:// URI 与引号清洗', () => {
  assert.equal(
    normalizeLocalPath('C:/Users/demo/Desktop/测试 报告/result.xlsx', { platform: 'win32' }),
    'C:\\Users\\demo\\Desktop\\测试 报告\\result.xlsx',
  );

  assert.equal(
    normalizeLocalPath('"C:\\Temp\\output dir\\data.csv\\"', { platform: 'win32' }),
    'C:\\Temp\\output dir\\data.csv',
  );

  assert.equal(
    normalizeLocalPath('file:///C:/Users/demo/%E6%96%87%E6%A1%A3/my%20report.md', {
      platform: 'win32',
    }),
    'C:\\Users\\demo\\文档\\my report.md',
  );

  assert.equal(
    normalizeLocalPath('~/exports/summary.pdf', {
      platform: 'win32',
      homeDir: 'C:\\Users\\demo',
    }),
    'C:\\Users\\demo\\exports\\summary.pdf',
  );

  assert.throws(() => normalizeLocalPath('C:\\bad"quote\\a.txt', { platform: 'win32' }));
  assert.throws(() => normalizeLocalPath('C:\\bad\0null\\a.txt', { platform: 'win32' }));
});

test('toFileUri & computeCommonDirectory: URI 编码与最长公共目录推导', () => {
  const uri = toFileUri('C:\\Users\\demo\\报告 2026\\汇总.md', { platform: 'win32' });
  assert.equal(uri, 'file:///C:/Users/demo/%E6%8A%A5%E5%91%8A%202026/%E6%B1%87%E6%80%BB.md');

  const common = computeCommonDirectory(
    [
      { path: 'C:\\Out\\sub1\\a.md', parentDir: 'C:\\Out\\sub1' },
      { path: 'C:\\out\\sub2\\b.png', parentDir: 'C:\\out\\sub2' },
    ],
    { platform: 'win32' },
  );
  assert.equal(common.toLowerCase(), 'c:\\out');

  const crossDrive = computeCommonDirectory(
    [
      { path: 'C:\\Out\\a.md', parentDir: 'C:\\Out' },
      { path: 'D:\\Backup\\b.md', parentDir: 'D:\\Backup' },
    ],
    { platform: 'win32' },
  );
  assert.equal(crossDrive, 'C:\\Out');
});

test('inspectFiles: 真实临时文件元数据采集、去重与缺失文件降级', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-file-dock-test-'));
  try {
    const mdFile = path.join(tmpRoot, '分析报告 01.md');
    const ps1File = path.join(tmpRoot, 'deploy.ps1');
    const missingFile = path.join(tmpRoot, 'not-exist.csv');

    fs.writeFileSync(mdFile, '# 报告标题\n内容测试\n', 'utf8');
    fs.writeFileSync(ps1File, 'Write-Host "hi"\n', 'utf8');

    const snap = inspectFiles([mdFile, mdFile, ps1File, missingFile], {
      title: '测试交付物',
    });

    assert.equal(snap.title, '测试交付物');
    assert.equal(snap.fileCount, 3); // 重复路径已自动去重
    assert.equal(snap.existingCount, 2);
    assert.equal(snap.commonDir, tmpRoot);

    const [first, second, third] = snap.files;
    assert.equal(first.name, '分析报告 01.md');
    assert.equal(first.kind, 'markdown');
    assert.equal(first.exists, true);
    assert.equal(first.isExecutable, false);
    assert.equal(first.previewable, true);

    assert.equal(second.name, 'deploy.ps1');
    assert.equal(second.isExecutable, true);
    assert.equal(second.kind, 'executable');
    assert.equal(second.previewable, false);

    assert.equal(third.name, 'not-exist.csv');
    assert.equal(third.exists, false);
    assert.equal(third.parentExists, true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('revealInFileManager: Windows explorer.exe /select verbatim 参数验证', () => {
  const calls = [];
  const mockSpawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    return { on() {}, unref() {} };
  };

  const fakeStatFile = () => ({ isDirectory: () => false, size: 128 });
  const resFile = revealInFileManager('C:/My Folder/中文 空格/report.xlsx', {
    platform: 'win32',
    spawnFn: mockSpawn,
    statSyncFn: fakeStatFile,
  });

  assert.equal(resFile.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, 'explorer.exe');
  assert.deepEqual(calls[0].args, ['/select,"C:\\My Folder\\中文 空格\\report.xlsx"']);
  assert.equal(calls[0].opts.windowsVerbatimArguments, true);

  const fakeStatDir = () => ({ isDirectory: () => true, size: 0 });
  const resDir = openDirectoryInFileManager('C:/My Folder/中文 空格', {
    platform: 'win32',
    spawnFn: mockSpawn,
    statSyncFn: fakeStatDir,
  });

  assert.equal(resDir.ok, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].args, ['"C:\\My Folder\\中文 空格"']);
  assert.equal(calls[1].opts.windowsVerbatimArguments, true);
});

test('openWithDefaultApp: 可执行后缀二次确认拦截与环境变量防命令注入', () => {
  const calls = [];
  const mockSpawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    return { on() {}, unref() {} };
  };
  const fakeStat = () => ({ isDirectory: () => false, size: 256 });

  // 1. 高危脚本默认拦截（包括 Windows 下默认关联 wscript 的 .js 以及 .bat/.ps1）
  const blocked = openWithDefaultApp('C:\\Temp\\run & calc.bat', {
    platform: 'win32',
    spawnFn: mockSpawn,
    statSyncFn: fakeStat,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.requiresConfirm, true);
  assert.equal(calls.length, 0);

  // 2. 用户二次确认后放行，且路径仅出现在 env 中，绝不拼接到命令行字符串
  const dangerousName = 'C:\\Temp\\report & calc.exe $(whoami) [1].bat';
  const allowed = openWithDefaultApp(dangerousName, {
    allowExecutable: true,
    platform: 'win32',
    spawnFn: mockSpawn,
    statSyncFn: fakeStat,
  });
  assert.equal(allowed.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, 'powershell.exe');
  assert.equal(calls[0].args.join(' ').includes('calc.exe'), false);
  assert.equal(calls[0].opts.env.AGY_FILE_DOCK_TARGET, dangerousName);
});

test('MCP Apps 协议契约: initialize, tools/list, resources/read 与构建产物检查', async () => {
  const initResp = await handleJsonRpcMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18' },
  });
  assert.equal(initResp.result.protocolVersion, '2025-06-18');
  assert.ok(initResp.result.capabilities.tools);
  assert.ok(initResp.result.capabilities.resources);
  assert.deepEqual(initResp.result.capabilities.extensions['io.modelcontextprotocol/ui'], {
    mimeTypes: [APP_RESOURCE_MIME],
  });

  // 模型可见工具仅 present_files 1 个，其余全部为 visibility: ['app']
  const listResp = await handleJsonRpcMessage({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
  });
  const modelVisible = listResp.result.tools.filter(
    (t) => !t._meta?.ui?.visibility || t._meta.ui.visibility.includes('model'),
  );
  assert.equal(modelVisible.length, 1);
  assert.equal(modelVisible[0].name, 'present_files');
  assert.equal(modelVisible[0]._meta.ui.resourceUri, APP_RESOURCE_URI);
  assert.equal(modelVisible[0]._meta['com.google.antigravity/ui'], undefined);

  if (fs.existsSync(HTML_PATH)) {
    const readResp = await handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'resources/read',
      params: { uri: APP_RESOURCE_URI },
    });
    const contentItem = readResp.result.contents[0];
    assert.equal(contentItem.uri, APP_RESOURCE_URI);
    assert.equal(contentItem.mimeType, APP_RESOURCE_MIME);
    assert.equal(contentItem._meta['com.google.antigravity/ui'].scrollable, false);
    assert.ok(contentItem.text.includes('<!DOCTYPE html>'));
    assert.ok(Buffer.byteLength(contentItem.text, 'utf8') < 10 * 1024 * 1024);
  }
});

test('createStdioFrameParser & 子进程端到端: UTF-8 中文半包切分与双帧交互', async () => {
  const received = [];
  const feed = createStdioFrameParser((msg, mode) => received.push({ msg, mode }));
  const payload = JSON.stringify({ jsonrpc: '2.0', id: 9, method: '中文测试' });
  const rawBuf = Buffer.from(
    `Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n${payload}`,
    'utf8',
  );
  // 故意在 UTF-8 多字节汉字中间逐字节切分喂入
  for (let i = 0; i < rawBuf.length; i += 3) {
    feed(rawBuf.subarray(i, Math.min(i + 3, rawBuf.length)));
  }
  assert.equal(received.length, 1);
  assert.equal(received[0].mode, 'lsp');
  assert.equal(received[0].msg.method, '中文测试');

  // 真实子进程 NDJSON 测试
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const linePromise = new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => {
      out += d.toString('utf8');
      if (out.includes('\n')) {
        resolve(JSON.parse(out.trim().split('\n')[0]));
      }
    });
    child.on('error', reject);
  });

  child.stdin.write(
    `${JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'ping' })}\n`,
  );
  child.stdin.end();

  const pong = await linePromise;
  assert.equal(pong.id, 42);
  assert.deepEqual(pong.result, {});
});

test('辅助分类与体积格式化校验', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.50 KB');
  assert.equal(classifyFileKind('.xlsx', false), 'spreadsheet');
  assert.equal(classifyFileKind('.md', false), 'markdown');
  assert.equal(classifyFileKind('.exe', false), 'executable');
  assert.equal(classifyFileKind('', true), 'folder');
});

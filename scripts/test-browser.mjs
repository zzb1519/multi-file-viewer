import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import XLSX from 'xlsx';

// Reuse the tooling already supplied by the declared Vue plugin and Mammoth deps.
const { createServer } = await import(pathToFileURL(createRequire(import.meta.resolve('@vitejs/plugin-vue')).resolve('vite')).href);
const JSZip = createRequire(import.meta.resolve('mammoth'))('jszip');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = path.join(root, 'node_modules', '.cache', 'viewer-browser-tests');
await mkdir(cache, { recursive: true });
const profile = await mkdtemp(path.join(cache, 'edge-'));
const candidates = [process.env.VIEWER_BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
let executable;
for (const candidate of candidates) {
  try { await access(candidate); executable = candidate; break; } catch {}
}
assert(executable, 'Set VIEWER_BROWSER to a Chromium browser executable.');

function makePdf(withText = true) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R] /Count 3 >>'
  ];
  for (let page = 1; page <= 3; page += 1) {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 9 0 R >> >> /Contents ${page * 2 + 2} 0 R >>`);
    const stream = withText ? `BT /F1 18 Tf 50 730 Td (Page ${page} searchable document) Tj 0 -35 Td (Alpha beta ALPHA) Tj 0 -35 Td (Literal a+b [test]) Tj ET` : '';
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let text = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(text));
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = Buffer.byteLength(text);
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  text += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  text += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return Buffer.from(text);
}

const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Name', 'Value'], ['Alpha', 'beta'], ['ALPHA', 'a+b']]), 'First');
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Second'], ['Alpha']]), 'Second');
const zip = new JSZip();
zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Alpha </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>beta</w:t></w:r></w:p><w:p><w:r><w:t>中文搜索 Alpha</w:t></w:r></w:p></w:body></w:document>');
function quotedPrintable(bytes) {
  const tokens = [];
  for (let index = 0; index < bytes.length; index += 1) {
    const value = bytes[index];
    if (value === 13 && bytes[index + 1] === 10) { tokens.push('\r\n'); index += 1; }
    else if ((value >= 33 && value <= 60) || (value >= 62 && value <= 126)) tokens.push(String.fromCharCode(value));
    else if (value === 32 || value === 9) tokens.push(String.fromCharCode(value));
    else tokens.push(`=${value.toString(16).toUpperCase().padStart(2, '0')}`);
  }
  let output = '';
  let column = 0;
  for (const token of tokens) {
    if (token === '\r\n') { output += token; column = 0; continue; }
    if (column + token.length > 72) { output += '=\r\n'; column = 0; }
    output += token;
    column += token.length;
  }
  return output;
}
const mhtmlBoundary = '----=_Part_1_Confluence';
const mhtmlHtml = '<!doctype html><html><head><meta charset="UTF-8"><title>Confluence export</title></head><body><h1>金融中台 - 调研纪要</h1><p>正文 quoted-printable 编码，并包含 <strong>格式</strong>。</p><p>搜索关键词：中文搜索</p><img src="cid:chart@example.test" alt="内嵌图表"><img src="file:///C:/export/attachment.png" alt="位置引用图片"><script>window.__mhtmlScriptExecuted = true</script></body></html>';
const mhtml = Buffer.from([
  'MIME-Version: 1.0',
  `Content-Type: multipart/related; boundary="${mhtmlBoundary}"`,
  '',
  `--${mhtmlBoundary}`,
  'Content-Type: text/html; charset=UTF-8',
  'Content-Transfer-Encoding: quoted-printable',
  'Content-Location: file:///C:/exported.html',
  '',
  quotedPrintable(Buffer.from(mhtmlHtml, 'utf8')),
  `--${mhtmlBoundary}`,
  'Content-Type: image/png',
  'Content-Transfer-Encoding: base64',
  'Content-ID: <chart@example.test>',
  'Content-Location: file:///C:/export/attachment.png',
  '',
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYuoAAAAASUVORK5CYII=',
  `--${mhtmlBoundary}--`,
  ''
].join('\r\n'));
const fixtures = {
  '/fixtures/document.pdf': makePdf(),
  '/fixtures/no-text.pdf': makePdf(false),
  '/fixtures/image.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100"><rect width="400" height="100" fill="white"/><text x="10" y="40">Alpha in image</text></svg>'),
  '/fixtures/broken.png': Buffer.from('invalid image'),
  '/fixtures/video.mp4': Buffer.alloc(0),
  '/fixtures/audio.mp3': Buffer.alloc(0),
  '/fixtures/unsupported.bin': Buffer.from('Alpha not supported'),
  '/fixtures/legacy.doc': Buffer.from('legacy binary placeholder'),
  '/fixtures/book.xlsx': XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }),
  '/fixtures/document.docx': await zip.generateAsync({ type: 'nodebuffer' }),
  '/fixtures/confluence-export.doc': mhtml,
  '/fixtures/document.md': Buffer.from('# Document\n\nAlpha **beta** and ALPHA.\n\n中文搜索，中文搜索。\n\nLiteral a+b [test].'),
  '/fixtures/document.txt': Buffer.from('Alpha alpha ALPHA\n中文搜索 中文搜索\na+b [test]'),
  '/fixtures/document.ts': Buffer.from('const Alpha = "alpha";\n// 中文搜索\nconst literal = "a+b";'),
  '/fixtures/document.html': Buffer.from('<!doctype html><html><head><title>Test</title></head><body><p>Alpha <b>beta</b></p><p>中文搜索 Alpha</p></body></html>')
};
if (process.env.MHTML_FIXTURE) {
  fixtures['/fixtures/real-confluence-export.doc'] = await readFile(process.env.MHTML_FIXTURE);
}
const server = await createServer({
  root,
  configFile: false,
  optimizeDeps: { include: ['react', 'react-dom/client', 'vue', 'pdfjs-dist', 'dompurify', 'lucide', 'mammoth/mammoth.browser', 'marked', 'prismjs', 'xlsx'] },
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{ name: 'test-fixtures', configureServer(vite) {
    vite.middlewares.use((request, response, next) => {
      const fixture = fixtures[request.url];
      if (request.url === '/fixtures/real-confluence-export.doc' && !fixture) {
        response.statusCode = 404;
        response.end('Set MHTML_FIXTURE to enable the real-export fixture.');
        return;
      }
      if (!fixture) return next();
      response.setHeader('Content-Type', request.url.endsWith('.html') ? 'text/html; charset=utf-8' : request.url.endsWith('.svg') ? 'image/svg+xml' : request.url.endsWith('.doc') ? 'application/msword; charset=UTF-8' : 'application/octet-stream');
      response.end(fixture);
    });
  } }]
});

let browser;
let socket;
try {
  await server.listen();
  const address = server.httpServer.address();
  const base = `http://127.0.0.1:${address.port}`;
  console.log(`Test server: ${base}`);
  browser = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  browser.on('error', error => console.error(error));
  let debuggingPort;
  for (let attempt = 0; attempt < 150; attempt += 1) {
    try { debuggingPort = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(debuggingPort, 'Browser did not start its debugging endpoint.');
  console.log(`Browser debugging port: ${debuggingPort}`);
  const page = await (await fetch(`http://127.0.0.1:${debuggingPort}/json/new?${encodeURIComponent(`${base}/scripts/browser-tests.html`)}`, { method: 'PUT' })).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(message.error); else resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') console.error('Browser exception:', message.params.exceptionDetails.text, message.params.exceptionDetails.exception?.description);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') console.error('Browser:', ...message.params.args.map(arg => arg.value ?? arg.description));
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  await send('Runtime.enable');
  console.log('Running viewer regression tests...');
  const result = await send('Runtime.evaluate', {
    expression: 'new Promise((resolve, reject) => { const started = Date.now(); const poll = () => { if (window.__viewerTests) window.__viewerTests.then(resolve, reject); else if (Date.now() - started > 45000) reject(new Error("Test module did not load")); else setTimeout(poll, 50); }; poll(); })',
    awaitPromise: true,
    returnByValue: true,
    timeout: 90000
  });
  assert(!result.exceptionDetails, result.exceptionDetails?.exception?.description ?? result.exceptionDetails?.text);
  const report = result.result.value;
  // Inspect real composited pixels: DOM/style assertions alone cannot detect a
  // transparent text layer whose opaque background covers the PDF canvas ink.
  const region = await send('Runtime.evaluate', {
    expression: `(() => {
      const mark = document.querySelector('.mfv-pdf-text-layer mark.is-active');
      const rect = mark.getBoundingClientRect();
      const canvas = mark.closest('.mfv-pdf-page').querySelector('canvas');
      const page = canvas.getBoundingClientRect();
      const x = Math.floor(rect.x), y = Math.floor(rect.y);
      const width = Math.ceil(rect.right) - x, height = Math.ceil(rect.bottom) - y;
      const ratio = canvas.width / page.width;
      const data = canvas.getContext('2d').getImageData(Math.round((x - page.x) * ratio), Math.round((y - page.y) * ratio), Math.round(width * ratio), Math.round(height * ratio)).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 80 && data[i+1] < 80 && data[i+2] < 80) ink++;
      return { x, y, width, height, scale: 1, ink };
    })()`, returnByValue: true
  });
  assert(!region.exceptionDetails, region.exceptionDetails?.text);
  const { ink, ...clip } = region.result.value;
  const crop = await send('Page.captureScreenshot', { format: 'png', clip });
  const pixels = await send('Runtime.evaluate', {
    expression: `(async () => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,${crop.data}')).blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 80 && data[i+1] < 80 && data[i+2] < 80) ink++;
      bitmap.close(); return ink;
    })()`, awaitPromise: true, returnByValue: true
  });
  assert(ink > 20 && pixels.result.value >= ink * 0.85, `PDF highlight obscured text: ${pixels.result.value}/${ink} dark pixels remain.`);
  report.results.push({ name: 'Opaque PDF search highlight preserves visible canvas text (pixel regression)' });
  report.passed += 1;
  console.log(JSON.stringify(report, null, 2));
  assert(report.failed === 0, `${report.failed} browser regression tests failed.`);
  {
    const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.VIEWER_SCREENSHOT ?? path.join(cache, 'toolbar.png'), Buffer.from(screenshot.data, 'base64'));
  }
  // Ask Chromium to retire its worker/render processes before closing the dev server.
  await Promise.race([send('Browser.close').catch(() => {}), new Promise(resolve => setTimeout(resolve, 2000))]);
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ id: 1000000, method: 'Browser.close' }));
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  socket?.close();
  if (browser && browser.exitCode === null) {
    const exited = new Promise(resolve => browser.once('exit', resolve));
    browser.kill();
    await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 2000))]);
  }
  server.httpServer?.closeAllConnections();
  await server.close();
  // Only remove the exact profile generated under this test's workspace cache.
  if (path.dirname(profile) === cache) {
    try { await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
    catch (error) {
      if (!['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(error.code)) throw error;
      console.warn('Browser profile is still locked; retained in the test cache.');
    }
  }
}

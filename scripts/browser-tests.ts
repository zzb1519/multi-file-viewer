import { MultiFileViewer, createViewer } from '../src/index';
import { GlobalWorkerOptions } from 'pdfjs-dist';
import type { MultiFileViewerOptions, ViewerApi } from '../src/types';
import { createElement, StrictMode, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MultiFileViewerReact } from '../src/react';
import { createApp, h, ref } from 'vue';
import { MultiFileViewerVue } from '../src/vue';

GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
const fixture = document.querySelector<HTMLElement>('#fixture')!;
const results: { name: string; error?: string }[] = [];
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
async function waitFor(condition: () => boolean, message = 'Timed out') {
  const start = performance.now();
  while (!condition()) {
    if (performance.now() - start > 10000) throw new Error(message);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
async function test(name: string, run: () => unknown) {
  try { await run(); results.push({ name }); }
  catch (error) { results.push({ name, error: error instanceof Error ? error.stack : String(error) }); }
}
function makeViewer(options: MultiFileViewerOptions = {}) {
  fixture.replaceChildren();
  return createViewer(fixture, { height: 500, toolbar: { variant: 'compact', filename: false, rotate: false, reset: false, download: false, fullscreen: false }, ...options });
}
async function load(api: ViewerApi, name: string) {
  await api.setFile(`/fixtures/${name}`);
  assert(!api.getState().error, api.getState().error?.message ?? 'File load failed');
}

async function run() {
  let api = makeViewer();
  await test('PDF text layers, total pages and literal/case-sensitive search', async () => {
    await load(api, 'document.pdf');
    assert(api.getState().pageCount === 3 && api.getState().currentPage === 1, 'PDF page state');
    assert(api.getState().canSearch && api.getState().canPaginate, 'PDF capabilities');
    assert(fixture.querySelectorAll('.mfv-pdf-text-layer').length === 3, 'Missing text layers');
    assert(api.search('alpha').total === 6, 'Case-insensitive PDF search');
    assert(api.search('Alpha', { caseSensitive: true }).total === 3, 'Case-sensitive PDF search');
    assert(api.search('a+b [test]').total === 3, 'Search must escape regexp characters');
    api.search('alpha');
  });
  await test('PDF jump, clamp, invalid input, scroll sync and match navigation', async () => {
    api.goToPage(2);
    assert(api.getState().currentPage === 2, 'Jump to page 2');
    api.goToPage(999);
    assert(api.getState().currentPage === 3, 'Clamp last page');
    api.previousPage();
    assert(api.getState().currentPage === 2, 'Previous page');
    api.nextPage();
    api.goToPage(NaN);
    assert(api.getState().currentPage === 3, 'Ignore invalid page');
    const viewport = fixture.querySelector<HTMLElement>('.mfv-viewport')!;
    viewport.scrollTop = 850;
    await waitFor(() => api.getState().currentPage === 2, 'Scroll did not update current page');
    api.search('searchable');
    api.nextMatch();
    assert(api.getState().currentPage === 2 && api.getState().search.current === 2, 'Next result jumps page');
    api.previousMatch();
    api.previousMatch();
    assert(api.getState().search.current === 3 && api.getState().currentPage === 3, 'Previous result wraps');
  });
  await test('Zoom/rotation/fit preserve PDF page and search highlights', async () => {
    api.setZoom(1.25);
    await waitFor(() => !api.getState().loading);
    assert(api.getState().currentPage === 3 && api.getState().search.total === 3, 'Zoom lost page/search');
    assert(fixture.querySelectorAll('mark.is-active').length > 0, 'Zoom lost active highlight');
    api.rotate();
    await waitFor(() => !api.getState().loading);
    assert(fixture.querySelector('.mfv-pdf-text-layer')?.getAttribute('data-main-rotation') === '90', 'Rotated text layer');
    api.fitWidth();
    await waitFor(() => !api.getState().loading);
    const page = fixture.querySelector<HTMLElement>('.mfv-pdf-page')!;
    const viewport = fixture.querySelector<HTMLElement>('.mfv-viewport')!;
    assert(Math.abs(page.getBoundingClientRect().width - (viewport.clientWidth - 32)) < 4, 'Fit width is inaccurate');
    api.clearSearch();
    assert(!fixture.querySelector('mark.mfv-search-highlight') && api.getState().search.total === 0, 'Clear highlights');
  });
  await test('Changing format clears PDF state and searches inline Markdown/Chinese', async () => {
    await load(api, 'document.md');
    assert(!api.getState().canPaginate && api.getState().pageCount === undefined, 'Stale PDF state');
    assert(api.search('Alpha beta').total === 1, 'Search across Markdown inline formatting');
    assert(fixture.querySelector('strong mark'), 'Inline formatting was lost');
    assert(api.search('中文搜索').total === 2, 'Chinese search');
    api.search('missing');
    assert(api.getState().search.current === 0, 'No-result state');
  });
  await test('Search input retains focus and handles IME, Enter, Shift+Enter and Escape', async () => {
    const input = fixture.querySelector<HTMLInputElement>('.mfv-search-input')!;
    input.focus();
    input.dispatchEvent(new CompositionEvent('compositionstart'));
    input.value = '中文';
    input.dispatchEvent(new InputEvent('input', { isComposing: true }));
    assert(api.getState().search.query === 'missing', 'Search fired during composition');
    input.value = '中文搜索';
    input.dispatchEvent(new CompositionEvent('compositionend'));
    assert(document.activeElement === input && api.getState().search.total === 2, 'Search input lost focus');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    assert(api.getState().search.current === 2, 'Enter next');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    assert(api.getState().search.current === 1, 'Shift+Enter previous');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    assert(input.value === '' && api.getState().search.total === 0, 'Escape clears');
  });
  await test('Text, code and Word search preserve content/formatting', async () => {
    await load(api, 'document.txt');
    assert(api.search('alpha').total === 3, 'Text search');
    api.clearSearch();
    assert(fixture.querySelector('.mfv-text')?.textContent?.includes('a+b [test]'), 'Text corrupted');
    await load(api, 'document.ts');
    assert(api.search('alpha').total === 2, 'Code search');
    assert(api.search('1').total === 0, 'Code line numbers must not be indexed');
    await load(api, 'document.docx');
    assert(api.search('Alpha beta').total === 1, 'Word inline search');
    assert(api.search('中文搜索').total === 1, 'Word Chinese search');
    assert(!api.getState().canPaginate, 'Word should not expose fake pages');
  });
  await test('Confluence MHTML .doc decodes QP HTML, inlines base64/CID images and remains searchable', async () => {
    await load(api, 'confluence-export.doc');
    assert(api.getState().kind === 'word' && api.getState().canSearch, 'MHTML file capabilities');
    const article = fixture.querySelector<HTMLElement>('.mfv-mhtml');
    assert(article?.textContent?.includes('金融中台 - 调研纪要'), 'UTF-8 quoted-printable body not decoded');
    assert(article?.querySelector('strong')?.textContent === '格式', 'MHTML formatting lost');
    assert(!article?.querySelector('script') && !(window as Window & { __mhtmlScriptExecuted?: boolean }).__mhtmlScriptExecuted, 'MHTML script was not sanitized');
    const images = Array.from(article?.querySelectorAll<HTMLImageElement>('img') ?? []);
    assert(images.length === 2 && images.every(image => image.src.startsWith('data:image/png;base64,')), 'CID/content-location image resources were not inlined');
    await Promise.all(images.map(image => image.decode()));
    assert(images.every(image => image.naturalWidth === 1), 'Inlined MHTML image did not decode');
    assert(api.search('中文搜索').total === 1, 'MHTML body search');
  });
  await test('MHTML detection uses content rather than misleading extension and keeps binary DOC unsupported', async () => {
    const archiveBlob = new Blob([new Uint8Array(await (await fetch('/fixtures/confluence-export.doc')).arrayBuffer())], { type: 'application/msword' });
    await api.setFile({ source: archiveBlob, name: 'confluence-export.doc' });
    assert(!api.getState().error && fixture.querySelector('.mfv-mhtml'), 'MHTML blob was not detected');
    await load(api, 'legacy.doc');
    assert(!fixture.querySelector('.mfv-mhtml') && fixture.textContent?.includes('.doc binary documents cannot be rendered safely'), 'Binary DOC should retain unsupported notice');
  });
  await test('Actual pasted Confluence export renders when supplied to the browser fixture server', async () => {
    const response = await fetch('/fixtures/real-confluence-export.doc');
    if (response.status === 404) return;
    assert(response.ok, 'Real MHTML fixture request failed');
    const blob = await response.blob();
    await api.setFile({ source: blob, name: 'research-summary.doc', type: 'word', mimeType: 'application/msword' });
    const text = fixture.querySelector('.mfv-mhtml')?.textContent?.trim();
    assert(text && text.includes('Confluence') === false && text.length > 100, 'Real Confluence MHTML body was not extracted');
    assert(api.getState().canSearch && api.search('接口').total > 0, 'Real MHTML text search unavailable');
  });
  await test('Excel searches active sheet, preserves query after sheet change', async () => {
    await load(api, 'book.xlsx');
    assert(api.search('alpha').total === 2, 'Excel search');
    api.setSheet('Second');
    await waitFor(() => !api.getState().loading);
    assert(api.getState().search.query === 'alpha' && api.getState().search.total === 1, 'Sheet search state');
  });
  await test('HTML iframe body can be searched and cleared', async () => {
    await load(api, 'document.html');
    assert(api.getState().canSearch, 'HTML search capability');
    assert(api.search('Alpha beta').total === 1, 'HTML inline search');
    assert(api.search('中文搜索').total === 1, 'HTML Chinese search');
    api.clearSearch();
    const doc = fixture.querySelector('iframe')!.contentDocument!;
    assert(!doc.querySelector('mark.mfv-search-highlight'), 'HTML highlights were not cleared');
  });
  api.destroy();

  await test('Toolbar controls follow actual file capabilities across format changes', async () => {
    api = makeViewer({ toolbar: { variant: 'compact', filename: false, print: true }, printable: true });
    const available = (action: string) => {
      const element = fixture.querySelector<HTMLElement>(`[data-action="${action}"]`);
      return Boolean(element && !element.hidden);
    };
    const check = (expected: { zoom: boolean; rotate: boolean; fitWidth: boolean; print: boolean; search: boolean; pages: boolean }) => {
      const state = api.getState();
      assert(state.canZoom === expected.zoom && available('zoom') === expected.zoom, `${state.kind}: zoom capability/control`);
      assert(state.canRotate === expected.rotate && available('rotate') === expected.rotate, `${state.kind}: rotate capability/control`);
      assert(state.canFitWidth === expected.fitWidth && available('fitWidth') === expected.fitWidth, `${state.kind}: fit-width capability/control`);
      assert(state.canPrint === expected.print && available('print') === expected.print, `${state.kind}: print capability/control`);
      assert(state.canReset === (expected.zoom || expected.rotate) && available('reset') === state.canReset, `${state.kind}: reset capability/control`);
      assert(state.canSearch === expected.search && !fixture.querySelector<HTMLElement>('.mfv-toolbar-search')!.hidden === expected.search, `${state.kind}: search visibility`);
      assert(state.canPaginate === expected.pages && !fixture.querySelector<HTMLElement>('.mfv-toolbar-pages')!.hidden === expected.pages, `${state.kind}: page visibility`);
      assert(state.canDownload && available('download'), `${state.kind}: download unavailable`);
    };
    await load(api, 'document.pdf');
    check({ zoom: true, rotate: true, fitWidth: true, print: true, search: true, pages: true });
    for (const name of ['document.txt', 'document.md', 'document.ts', 'document.docx']) {
      await load(api, name);
      check({ zoom: true, rotate: true, fitWidth: false, print: true, search: true, pages: false });
    }
    await load(api, 'book.xlsx');
    check({ zoom: true, rotate: false, fitWidth: false, print: true, search: true, pages: false });
    const excel = api.getState();
    api.rotate();
    api.fitWidth();
    assert(api.getState().rotate === excel.rotate && api.getState().zoom === excel.zoom && !api.getState().loading, 'Unsupported Excel actions changed state');
    await load(api, 'document.html');
    check({ zoom: false, rotate: false, fitWidth: false, print: true, search: true, pages: false });
    await load(api, 'image.svg');
    check({ zoom: true, rotate: true, fitWidth: true, print: true, search: false, pages: false });
    assert(api.search('Alpha').total === 0 && api.getState().search.query === '' && !fixture.querySelector('mark'), 'Image search must be unavailable');
    api.fitWidth();
    await waitFor(() => !api.getState().loading);
    const image = fixture.querySelector<HTMLImageElement>('.mfv-image')!;
    const viewport = fixture.querySelector<HTMLElement>('.mfv-viewport')!;
    assert(Math.abs(image.getBoundingClientRect().width - (viewport.clientWidth - 32)) < 4, 'Image fit-width did not scale');
    for (const name of ['audio.mp3', 'video.mp4', 'legacy.doc', 'unsupported.bin']) {
      await load(api, name);
      check({ zoom: false, rotate: false, fitWidth: false, print: false, search: false, pages: false });
      const before = api.getState();
      api.zoomIn(); api.rotate(); api.reset(); api.fitWidth(); api.search('Alpha');
      assert(api.getState().zoom === before.zoom && api.getState().rotate === before.rotate && !api.getState().loading, `${name}: unsupported APIs changed state`);
      assert(api.getState().search.total === 0 && !fixture.querySelector('mark'), `${name}: stale highlights`);
    }
    await load(api, 'no-text.pdf');
    check({ zoom: true, rotate: true, fitWidth: true, print: true, search: false, pages: true });
    api.destroy();
  });

  await test('Error/loading states hide unsupported actions and overflow never exposes them', async () => {
    fixture.replaceChildren();
    const viewer = new MultiFileViewer(fixture, { toolbar: { filename: false, print: true }, printable: true });
    api = viewer.api;
    assert(!api.getState().canZoom && !api.getState().canDownload, 'Empty viewer capabilities');
    assert(fixture.querySelector<HTMLElement>('[data-action="zoom"]')!.hidden, 'Empty viewer zoom visible');
    await load(api, 'book.xlsx');
    fixture.style.width = '230px';
    await frame(); await frame();
    fixture.querySelectorAll<HTMLElement>('.mfv-toolbar-menu [data-action]').forEach(element => {
      assert(!['rotate', 'fitWidth'].includes(element.dataset.action!), 'Unsupported action moved into overflow');
    });
    viewer.setOptions({ downloadable: false, printable: false });
    assert(!api.getState().canDownload && !api.getState().canPrint, 'Policy options did not update capabilities');
    assert(fixture.querySelector<HTMLElement>('[data-action="download"]') === null, 'Download policy ignored');
    fixture.style.width = '1100px';
    await api.setFile('/fixtures/broken.png');
    assert(Boolean(api.getState().error) && !api.getState().canZoom && !api.getState().canPrint && !api.getState().canSearch, 'Broken image capabilities');
    assert(fixture.querySelector<HTMLElement>('[data-action="zoom"]')!.hidden, 'Broken image zoom visible');
    viewer.destroy();
  });

  await test('PDF text-layer option disables search without disabling PDF navigation', async () => {
    api = makeViewer({ pdf: { renderTextLayer: false } });
    await load(api, 'document.pdf');
    assert(api.getState().canPaginate && api.getState().canZoom && !api.getState().canSearch, 'PDF with disabled text layer');
    assert(fixture.querySelector<HTMLElement>('.mfv-toolbar-search')!.hidden, 'Search shown without text');
    api.destroy();
  });

  await test('Enabled text printing opens a styled local frame without search markup', async () => {
    api = makeViewer({ printable: true });
    await load(api, 'document.txt');
    api.search('alpha');
    let printed = false;
    const observer = new MutationObserver(records => {
      for (const record of records) {
        record.addedNodes.forEach(node => {
          if (node instanceof HTMLIFrameElement && node.classList.contains('mfv-print-frame')) {
            // Stub the print dialog while still exercising iframe loading and dispatch.
            node.contentWindow!.print = () => { printed = true; };
          }
        });
      }
    });
    observer.observe(document.body, { childList: true });
    try {
      api.print();
      await waitFor(() => printed, 'Print frame never invoked print');
      const print = document.querySelector<HTMLIFrameElement>('.mfv-print-frame')!;
      assert(print.srcdoc.includes('<style') && print.srcdoc.includes('Alpha alpha ALPHA'), 'Print content/styles missing');
      assert(!print.contentDocument!.querySelector('mark.mfv-search-highlight'), 'Search highlights leaked into print');
    } finally {
      observer.disconnect();
      document.querySelectorAll('.mfv-print-frame').forEach(frame => frame.remove());
      api.destroy();
    }
  });

  await test('Custom toolbar mount/cleanup, subscriptions and callback-only updates', async () => {
    fixture.replaceChildren();
    let mounts = 0;
    let cleanups = 0;
    let renders = 0;
    const viewer = new MultiFileViewer(fixture, {
      toolbar: true,
      renderToolbar(container, api) {
        mounts += 1;
        const label = document.createElement('span');
        container.append(label);
        const unsubscribe = api.subscribe(state => { label.textContent = `${state.zoom * 100}%`; });
        return () => { cleanups += 1; unsubscribe(); };
      },
      renderers: [{ kind: 'text', render(container) { renders += 1; container.innerHTML = '<pre class="mfv-text">Alpha beta</pre>'; } }]
    });
    const custom = viewer.api;
    await load(custom, 'document.txt');
    const before = renders;
    viewer.setOptions({ onZoomChange() {} });
    assert(renders === before, 'Callback update restarted renderer');
    let notifications = 0;
    const unsubscribe = custom.subscribe(state => { notifications += 1; state.search.query = 'mutated'; });
    custom.zoomIn();
    await waitFor(() => !custom.getState().loading);
    assert(mounts === 1 && notifications > 1, 'Toolbar remounted / subscription failed');
    assert(custom.getState().search.query === '', 'Snapshot mutation leaked');
    unsubscribe();
    const count = notifications;
    custom.search('alpha');
    assert(count === notifications, 'Unsubscribe failed');
    viewer.setOptions({ toolbar: false });
    assert(cleanups === 1 && fixture.querySelector<HTMLElement>('.mfv-toolbar')!.hidden, 'Toolbar cleanup');
    viewer.setOptions({ toolbar: true, renderToolbar: undefined });
    assert(Boolean(fixture.querySelector('.mfv-zoom-input')), 'Default toolbar did not return');
    viewer.destroy();
    assert(cleanups === 1 && !fixture.children.length, 'Destroy cleanup');
  });

  await test('PDF built-in input commits on Enter and blur, and ignores empty values', async () => {
    api = makeViewer();
    await load(api, 'document.pdf');
    const input = fixture.querySelector<HTMLInputElement>('.mfv-page-input')!;
    input.focus(); input.value = '2';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    assert(api.getState().currentPage === 2, 'Enter did not commit page');
    input.focus(); input.value = '3'; input.blur();
    assert(api.getState().currentPage === 3, 'Blur did not commit page');
    input.focus(); input.value = ''; input.blur();
    assert(api.getState().currentPage === 3 && input.value === '3', 'Blank input should restore current page');
    api.destroy();
  });

  await test('Custom PDF input accepts strings, moves the viewport and preserves requests during rendering', async () => {
    let input!: HTMLInputElement;
    api = makeViewer({ renderToolbar(container, custom) {
      input = document.createElement('input');
      const commit = () => custom.goToPage(input.value);
      input.onblur = commit;
      input.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); commit(); } };
      container.append(input);
      return custom.subscribe(state => {
        input.disabled = state.loading || !state.canPaginate;
        if (document.activeElement !== input) input.value = String(state.currentPage ?? 1);
      });
    } });
    await load(api, 'document.pdf');
    const viewport = fixture.querySelector<HTMLElement>('.mfv-viewport')!;
    const assertPageVisible = async (page: number) => {
      await frame(); await frame();
      const rect = fixture.querySelector<HTMLElement>(`.mfv-pdf-page[data-page="${page}"]`)!.getBoundingClientRect();
      assert(api.getState().currentPage === page && Math.abs(rect.top - viewport.getBoundingClientRect().top) < 2, 'Page state/viewport mismatch');
    };
    input.focus(); input.value = '2';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await assertPageVisible(2);
    input.value = '3'; input.blur();
    await assertPageVisible(3);
    for (const invalid of ['', ' ', 'NaN', 'bad', Infinity]) api.goToPage(invalid);
    assert(api.getState().currentPage === 3, 'Invalid input changed current page');
    api.setZoom(1.2);
    api.goToPage('2');
    await waitFor(() => !api.getState().loading);
    await assertPageVisible(2);
    let navigated = false;
    const unsubscribe = api.subscribe(state => {
      if (!state.loading && !navigated) { navigated = true; api.goToPage('3'); }
    });
    // A request from a ready subscriber must not be overwritten by restoration.
    navigated = false;
    api.setZoom(1.1);
    await waitFor(() => !api.getState().loading);
    await assertPageVisible(3);
    unsubscribe(); api.destroy();
  });

  await test('Watermark options update without reloading, cover scrolling/iframe views and do not block search or clicks', async () => {
    fixture.replaceChildren();
    const viewer = new MultiFileViewer(fixture, { height: 500, watermark: false });
    api = viewer.api;
    await load(api, 'document.pdf');
    const surface = fixture.querySelector('.mfv-render-surface');
    const overlay = fixture.querySelector<HTMLElement>('.mfv-watermark')!;
    assert(overlay.hidden, 'Watermark should be off by default');
    viewer.setOptions({ watermark: { text: ['内部资料 <&>', '用户 123'], color: '#cc0000', opacity: 0.2, fontSize: 20, rotate: -30, fontWeight: 600, gap: [50, 40] } });
    assert(!overlay.hidden && !api.getState().loading && fixture.querySelector('.mfv-render-surface') === surface, 'Watermark reloaded document');
    const svg = new DOMParser().parseFromString(decodeURIComponent(overlay.style.backgroundImage.split(',')[1].split('"')[0]), 'image/svg+xml');
    assert(svg.querySelectorAll('text').length === 2 && svg.querySelector('text')?.textContent === '内部资料 <&>', 'Watermark text was not escaped/preserved');
    assert(svg.querySelector('g')?.getAttribute('opacity') === '0.2' && svg.querySelector('text')?.getAttribute('fill') === '#cc0000', 'Watermark style ignored');
    const tile = new Image();
    tile.src = overlay.style.backgroundImage.slice(5, -2);
    await tile.decode();
    const canvas = document.createElement('canvas');
    canvas.width = tile.naturalWidth; canvas.height = tile.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(tile, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    assert(pixels.some((value, index) => index % 4 === 3 && value > 0), 'Watermark image rendered no visible text');
    const rect = overlay.getBoundingClientRect();
    const viewport = fixture.querySelector<HTMLElement>('.mfv-viewport')!;
    assert(Math.abs(rect.height - viewport.clientHeight) < 2 && getComputedStyle(overlay).pointerEvents === 'none', 'Overlay dimensions/input handling');
    assert(!document.elementFromPoint(rect.left + 10, rect.top + 10)?.closest('.mfv-watermark'), 'Watermark intercepts clicks');
    api.goToPage(3);
    await frame();
    assert(overlay.getBoundingClientRect().top === rect.top, 'Watermark scrolled away');
    viewer.setOptions({ width: 400, height: 350 });
    await waitFor(() => !api.getState().loading);
    assert(Math.abs(overlay.getBoundingClientRect().width - viewport.getBoundingClientRect().width) < 2 && overlay.getBoundingClientRect().height < rect.height, 'Watermark did not follow resize');
    assert(api.search('内部资料').total === 0 && api.search('alpha').total === 6, 'Watermark interfered with search');
    await load(api, 'document.html');
    assert(!overlay.hidden && overlay.getBoundingClientRect().height > 0, 'HTML overlay missing');
    api.setWatermark({ enabled: false });
    assert(overlay.hidden, 'Enabled false ignored');
    api.setWatermark(true);
    assert(!overlay.hidden && overlay.style.backgroundImage.includes('Confidential'), 'Default watermark missing');
    api.setWatermark(false);
    assert(overlay.hidden && overlay.style.backgroundImage === '', 'Watermark not removed');
    viewer.destroy();
    assert(!fixture.querySelector('.mfv-watermark'), 'Watermark cleanup');
  });

  await test('Rapid PDF render/file switching cannot write stale state or DOM', async () => {
    api = makeViewer();
    const pending = api.setFile('/fixtures/document.pdf');
    await api.setFile('/fixtures/document.txt');
    await pending;
    assert(api.getState().kind === 'text' && !fixture.querySelector('.mfv-pdf'), 'Stale PDF file render');
    await load(api, 'document.pdf');
    api.setZoom(1.1);
    api.setZoom(1.2);
    api.setZoom(1.3);
    await waitFor(() => !api.getState().loading);
    assert(api.getState().zoom === 1.3 && fixture.querySelectorAll('.mfv-pdf-page').length === 3, 'Stale zoom render');
    api.destroy();
  });

  await test('Compact toolbar fits wide and narrow containers', async () => {
    api = makeViewer();
    await load(api, 'document.pdf');
    const toolbar = fixture.querySelector<HTMLElement>('.mfv-toolbar')!;
    const search = fixture.querySelector<HTMLElement>('.mfv-toolbar-search')!;
    assert(search.getBoundingClientRect().left > toolbar.getBoundingClientRect().width / 2, 'Search should align right');
    fixture.style.width = '320px';
    await frame(); await frame();
    assert(toolbar.scrollWidth <= toolbar.clientWidth + 1, 'Narrow toolbar overflows');
    fixture.style.width = '1100px';
    await frame(); await frame();
  });
  api.destroy();

  await test('React ref subscription survives StrictMode and state updates do not reload the file', async () => {
    fixture.replaceChildren();
    const root = createRoot(fixture);
    let refApi: ViewerApi | null = null;
    let loads = 0;
    let renders = 0;
    let notifications = 0;
    const textRenderer = { kind: 'text' as const, render(container: HTMLElement) {
      renders += 1;
      container.innerHTML = '<pre class="mfv-text">Alpha beta alpha</pre>';
    } };
    function App() {
      const viewer = useRef<ViewerApi>(null);
      const [zoom, setZoom] = useState(1);
      useLayoutEffect(() => {
        refApi = viewer.current;
        return viewer.current!.subscribe(state => { notifications += 1; setZoom(state.zoom); });
      }, []);
      return createElement('div', null,
        createElement('span', { id: 'react-zoom' }, String(zoom)),
        createElement(MultiFileViewerReact, {
          ref: viewer,
          file: { source: '/fixtures/document.txt', name: 'document.txt' },
          toolbar: false,
          renderers: [textRenderer],
          onLoad() { loads += 1; }
        })
      );
    }
    try {
      root.render(createElement(StrictMode, null, createElement(App)));
      await waitFor(() => loads > 0);
      const before = renders;
      refApi!.zoomIn();
      await waitFor(() => fixture.querySelector('#react-zoom')?.textContent === '1.15');
      await frame(); await frame();
      assert(notifications > 1, 'React ref subscribe failed');
      assert(renders === before + 1 && loads === 1, 'React state update reloaded document');
      assert(refApi!.search('alpha').total === 2, 'React ref search');
      assert(typeof refApi!.goToPage === 'function', 'React ref page API');
      refApi!.setWatermark({ text: 'React watermark' });
      assert(!fixture.querySelector<HTMLElement>('.mfv-watermark')!.hidden, 'React watermark API');
    } finally { root.unmount(); }
  });

  await test('Vue ref exposes search, paging and subscriptions', async () => {
    fixture.replaceChildren();
    const viewer = ref<ViewerApi & { api: ViewerApi }>();
    let loads = 0;
    const app = createApp({ setup() {
      return () => h(MultiFileViewerVue, { ref: viewer, options: { file: '/fixtures/document.txt', toolbar: false, onLoad() { loads += 1; } } });
    } });
    try {
      app.mount(fixture);
      await waitFor(() => loads === 1);
      assert(viewer.value!.search('alpha').total === 3, 'Vue ref search');
      let updates = 0;
      const unsubscribe = viewer.value!.subscribe(() => { updates += 1; });
      viewer.value!.zoomIn();
      assert(updates > 1, 'Vue ref subscribe');
      assert(viewer.value!.api.getState().kind === 'text', 'Vue api accessor');
      assert(typeof viewer.value!.goToPage === 'function', 'Vue page API');
      viewer.value!.setWatermark({ text: 'Vue watermark' });
      assert(!fixture.querySelector<HTMLElement>('.mfv-watermark')!.hidden, 'Vue watermark API');
      unsubscribe();
    } finally { app.unmount(); }
  });

  // Leave the compact PDF toolbar visible for optional screenshot review.
  api = makeViewer();
  await load(api, 'document.pdf');
  api.search('alpha');
  fixture.querySelector<HTMLElement>('.mfv-root')!.style.setProperty('--mfv-search-highlight', '#fff0a0');
  fixture.querySelector<HTMLElement>('.mfv-root')!.style.setProperty('--mfv-search-active-highlight', '#ffbd66');
  return { passed: results.filter(result => !result.error).length, failed: results.filter(result => result.error).length, results };
}

(window as unknown as { __viewerTests: Promise<unknown> }).__viewerTests = run();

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
      unsubscribe();
    } finally { app.unmount(); }
  });

  // Leave the compact PDF toolbar visible for optional screenshot review.
  api = makeViewer();
  await load(api, 'document.pdf');
  api.search('alpha');
  return { passed: results.filter(result => !result.error).length, failed: results.filter(result => result.error).length, results };
}

(window as unknown as { __viewerTests: Promise<unknown> }).__viewerTests = run();

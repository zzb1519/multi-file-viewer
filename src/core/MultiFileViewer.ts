import { nativeRenderers } from '../renderers';
import { resolveOptions } from '../defaults';
import type {
  FileKind,
  FileSource,
  LoadedFile,
  MultiFileViewerOptions,
  RequiredViewerOptions,
  SearchOptions,
  ToolbarRenderer,
  ViewerApi,
  ViewerFile,
  ViewerRenderer,
  ViewerSearchState,
  ViewerStateListener,
  ViewerState
} from '../types';
import { clearElement, createElement, formatSize, makeButton, setStyles } from '../utils/dom';
import { downloadUrl, loadFile, normalizeFile, releaseLoadedFile } from '../utils/file';
import { renderIcon, type IconName } from '../utils/icons';
import { Toolbar } from './Toolbar';
import { clearHighlights, highlightText, type SearchMatch } from './search';
import { contentCapabilities } from './capabilities';
import { Watermark } from './Watermark';

const ROOT_CLASS = 'mfv-root';

export class MultiFileViewer {
  private readonly root: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly viewport: HTMLElement;
  private readonly content: HTMLElement;
  private readonly watermark: Watermark;
  private toolbarResizeObserver?: ResizeObserver;
  private options: RequiredViewerOptions;
  private file?: LoadedFile;
  private renderer?: ViewerRenderer;
  private renderToken = 0;
  private destroyed = false;
  private state: ViewerState;
  private readonly listeners = new Set<ViewerStateListener>();
  private defaultToolbar?: Toolbar;
  private customToolbar?: ToolbarRenderer;
  private toolbarCleanup?: () => void;
  private renderController?: AbortController;
  private renderRevision = 0;
  private rendering = false;
  private pendingLoad = false;
  private matches: SearchMatch[] = [];
  private scrollFrame = 0;
  private pageObserver?: IntersectionObserver;
  private pendingPage?: number;

  readonly api: ViewerApi;

  constructor(target: HTMLElement | string, options: MultiFileViewerOptions = {}) {
    const element = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
    if (!element) {
      throw new Error('MultiFileViewer target element was not found.');
    }

    this.options = resolveOptions(options);
    this.root = createElement('div', { className: `${ROOT_CLASS} ${this.options.className}`.trim() });
    this.toolbar = createElement('div', { className: 'mfv-toolbar' });
    this.viewport = createElement('div', { className: 'mfv-viewport' });
    this.content = createElement('div', { className: 'mfv-content' });
    this.viewport.appendChild(this.content);
    const body = createElement('div', { className: 'mfv-body' });
    this.watermark = new Watermark();
    body.append(this.viewport, this.watermark.element);
    this.root.append(this.toolbar, body);
    element.appendChild(this.root);
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    document.addEventListener('click', this.handleDocumentClick);
    this.viewport.addEventListener('scroll', this.handleScroll, { passive: true });

    this.state = {
      kind: this.options.type ?? 'unknown',
      loading: false,
      zoom: this.options.initialZoom,
      rotate: 0,
      fullscreen: false,
      canPaginate: false,
      canSearch: false,
      ...contentCapabilities(this.content),
      canDownload: false,
      canFullscreen: Boolean(document.fullscreenEnabled && this.root.requestFullscreen),
      search: emptySearch()
    };

    this.api = this.createApi();
    this.applyRootOptions();
    if (typeof ResizeObserver !== 'undefined') {
      this.toolbarResizeObserver = new ResizeObserver(() => {
        this.updateToolbarOverflow();
      });
      this.toolbarResizeObserver.observe(this.toolbar);
    }
    this.renderToolbar();
    this.options.onReady?.(this.api);

    if (this.options.file) {
      void this.api.setFile(this.options.file, {
        filename: this.options.filename,
        type: this.options.type
      });
    } else {
      this.renderEmpty();
    }
  }

  setOptions(options: MultiFileViewerOptions): void {
    if (this.destroyed) return;
    const previous = this.options;
    const previousFile = this.options.file;
    this.options = resolveOptions({
      ...this.options,
      ...options,
      toolbar: mergeToolbar(this.options.toolbar, options.toolbar),
      theme: {
        ...this.options.theme,
        ...options.theme
      },
      layout: {
        ...this.options.layout,
        ...options.layout
      },
      language: options.language ?? this.options.language,
      locale: mergeLocale(this.options.locale, options.locale),
      excel: {
        ...this.options.excel,
        ...options.excel
      },
      pdf: {
        ...this.options.pdf,
        ...options.pdf
      },
      code: {
        ...this.options.code,
        ...options.code
      },
      word: {
        ...this.options.word,
        ...options.word
      },
      renderers: options.renderers ?? this.options.renderers
    });
    this.applyRootOptions();
    this.renderToolbar();

    if (previous.downloadable !== this.options.downloadable || previous.printable !== this.options.printable) {
      this.updateState({});
    }

    if (options.file && !sameFile(options.file, previousFile)) {
      void this.api.setFile(options.file, {
        filename: options.filename,
        type: options.type
      });
      return;
    }

    // Framework renders frequently replace callback identities. Only document-affecting
    // options should restart parsing/rendering, not a toolbar state update.
    if (this.file && (renderOptionsKey(previous) !== renderOptionsKey(this.options)
      || previous.renderers.length !== this.options.renderers.length
      || previous.renderers.some((renderer, index) => renderer !== this.options.renderers[index]))) {
      void this.renderCurrentFile();
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.renderToken += 1;
    this.renderController?.abort();
    this.pageObserver?.disconnect();
    cancelAnimationFrame(this.scrollFrame);
    this.toolbarCleanup?.();
    this.listeners.clear();
    this.renderer?.destroy?.();
    releaseLoadedFile(this.file);
    this.toolbarResizeObserver?.disconnect();
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('click', this.handleDocumentClick);
    this.viewport.removeEventListener('scroll', this.handleScroll);
    this.root.remove();
  }

  private createApi(): ViewerApi {
    return {
      setFile: async (file, options) => {
        await this.setFile(file, options);
      },
      getState: () => this.snapshot(),
      subscribe: listener => {
        if (this.destroyed) return () => {};
        this.listeners.add(listener);
        listener(this.snapshot());
        return () => { this.listeners.delete(listener); };
      },
      goToPage: page => this.goToPage(page),
      nextPage: () => this.goToPage((this.state.currentPage ?? 1) + 1),
      previousPage: () => this.goToPage((this.state.currentPage ?? 1) - 1),
      search: (query, options) => this.search(query, options),
      nextMatch: () => this.activateMatch(this.state.search.current),
      previousMatch: () => this.activateMatch(this.state.search.current - 2),
      clearSearch: () => { this.search(''); },
      zoomIn: () => this.setZoom(this.state.zoom + this.options.zoomStep),
      zoomOut: () => this.setZoom(this.state.zoom - this.options.zoomStep),
      setZoom: (zoom) => this.setZoom(zoom),
      rotate: (degrees = 90) => this.setRotate(this.state.rotate + degrees),
      reset: () => {
        if (!this.state.canReset || this.destroyed) return;
        this.updateState({ zoom: this.options.initialZoom, rotate: 0 });
        this.options.onZoomChange?.(this.state.zoom);
        this.options.onRotateChange?.(this.state.rotate);
        void this.renderCurrentFile();
      },
      fitWidth: () => this.fitWidth(),
      fullscreen: async (enabled) => {
        await this.setFullscreen(enabled);
      },
      download: async (filename) => {
        await this.download(filename);
      },
      print: () => this.print(),
      setSheet: (sheetName) => {
        this.setSheet(sheetName);
      },
      setWatermark: watermark => this.setOptions({ watermark }),
      destroy: () => this.destroy()
    };
  }

  private async setFile(input: ViewerFile | FileSource, fallback?: { filename?: string; type?: FileKind }): Promise<void> {
    if (this.destroyed) return;
    const token = ++this.renderToken;
    this.renderController?.abort();
    this.pageObserver?.disconnect();
    this.rendering = false;
    this.pendingPage = undefined;
    this.matches = [];
    this.pendingLoad = true;
    this.renderer?.destroy?.();
    releaseLoadedFile(this.file);
    this.file = undefined;
    this.updateState({
      loading: true,
      error: undefined,
      activeSheet: undefined,
      pageCount: undefined,
      currentPage: undefined,
      canPaginate: false,
      canSearch: false,
      ...contentCapabilities(this.content),
      canDownload: false,
      search: emptySearch(),
      file: undefined,
      kind: fallback?.type ?? 'unknown'
    });
    this.renderLoading();

    try {
      const normalized = normalizeFile(input, fallback);
      const loadedFile = await loadFile(normalized, {
        headers: this.options.requestHeaders,
        mode: this.options.requestMode,
        credentials: this.options.requestCredentials,
        cache: this.options.requestCache,
        referrerPolicy: this.options.referrerPolicy,
        withCredentials: this.options.withCredentials
      });
      if (this.destroyed || token !== this.renderToken) {
        releaseLoadedFile(loadedFile);
        return;
      }

      this.file = loadedFile;
      this.updateState({
        file: loadedFile,
        kind: loadedFile.kind,
        error: undefined
      });
      await this.renderCurrentFile(token);
    } catch (error) {
      if (this.destroyed || token !== this.renderToken) {
        return;
      }
      const normalizedError = error instanceof Error ? error : new Error(String(error));
      this.updateState({ loading: false, error: normalizedError });
      this.renderError(normalizedError);
      this.options.onError?.(normalizedError);
    }
  }

  private async renderCurrentFile(token = this.renderToken): Promise<void> {
    if (!this.file || this.destroyed) {
      return;
    }

    const revision = ++this.renderRevision;
    this.renderController?.abort();
    const controller = new AbortController();
    this.renderController = controller;
    this.pageObserver?.disconnect();
    this.renderer?.destroy?.();
    const page = this.state.currentPage;
    const scrollTop = this.viewport.scrollTop;
    const scrollLeft = this.viewport.scrollLeft;
    this.rendering = true;
    this.matches = [];
    this.updateState({ loading: true });
    clearElement(this.content);
    // Superseded async renderers can only write into their detached surface.
    const surface = createElement('div', { className: 'mfv-render-surface' });
    this.content.append(surface);
    this.renderer = this.findRenderer(this.file.kind);
    const renderer = this.renderer;

    try {
      await renderer.render(surface, {
        file: this.file,
        state: { ...this.state },
        options: this.options,
        setState: (patch) => {
          if (!controller.signal.aborted) this.updateState(patch);
        },
        setSheet: (sheetName) => this.setSheet(sheetName),
        signal: controller.signal
      });
      if (this.destroyed || controller.signal.aborted || revision !== this.renderRevision || token !== this.renderToken) return;
      this.rendering = false;
      const canPaginate = this.state.kind === 'pdf' && Boolean(this.state.pageCount);
      const canSearch = this.searchRoots().some(root => Boolean(root.textContent?.trim()));
      this.viewport.scrollTop = scrollTop;
      this.viewport.scrollLeft = scrollLeft;
      let currentPage = this.state.currentPage;
      if (canPaginate) {
        currentPage = clamp(this.pendingPage ?? page ?? 1, 1, this.state.pageCount!);
        const element = this.content.querySelector<HTMLElement>(`.mfv-pdf-page[data-page="${currentPage}"]`);
        if (element) this.scrollToElement(element, false);
      }
      this.pendingPage = undefined;
      // Restore position before notifying ready listeners, so their page requests win.
      this.updateState({ loading: false, error: undefined, canPaginate, canSearch, currentPage });
      if (canPaginate) this.observePages();
      this.rebuildSearch(false);
      if (this.pendingLoad) {
        this.pendingLoad = false;
        this.options.onLoad?.(this.snapshot());
      }
    } catch (error) {
      if (this.destroyed || controller.signal.aborted || revision !== this.renderRevision || token !== this.renderToken) {
        return;
      }
      const normalizedError = error instanceof Error ? error : new Error(String(error));
      this.rendering = false;
      this.matches = [];
      this.updateState({ loading: false, error: normalizedError, canSearch: false, canPaginate: false });
      this.renderError(normalizedError);
      this.options.onError?.(normalizedError);
    }
  }

  private findRenderer(kind: FileKind): ViewerRenderer {
    const renderers = [...this.options.renderers, ...nativeRenderers];
    return renderers.find((renderer) => {
      const kinds = Array.isArray(renderer.kind) ? renderer.kind : [renderer.kind];
      return kinds.includes(kind);
    }) ?? nativeRenderers[nativeRenderers.length - 1];
  }

  private renderToolbar(): void {
    const toolbar = this.options.toolbar;
    this.toolbar.hidden = !toolbar.visible;
    const custom = toolbar.visible ? this.options.renderToolbar : undefined;
    if (this.customToolbar !== custom || !toolbar.visible) {
      this.toolbarCleanup?.();
      this.toolbarCleanup = undefined;
      this.customToolbar = undefined;
      this.defaultToolbar = undefined;
      this.toolbar.replaceChildren();
    }
    if (!toolbar.visible) return;
    if (custom) {
      if (this.customToolbar !== custom) {
        this.toolbar.removeAttribute('data-variant');
        this.customToolbar = custom;
        this.toolbarCleanup = custom(this.toolbar, this.api) || undefined;
      }
      return;
    }
    this.defaultToolbar ??= new Toolbar(this.toolbar, this.api);
    this.defaultToolbar.update(this.options, this.state);
    requestAnimationFrame(() => {
      this.updateToolbarOverflow();
    });
  }

  private bindButton(icon: IconName, title: string, handler: () => void): HTMLButtonElement {
    const button = makeButton(renderIcon(icon), title, 'mfv-toolbar-button mfv-icon-button', true);
    button.addEventListener('click', handler);
    return button;
  }

  private updateToolbarOverflow(): void {
    if (!this.options.toolbar.visible || !this.toolbar.isConnected) {
      return;
    }

    const right = this.toolbar.querySelector<HTMLElement>('.mfv-toolbar-actions');
    if (!right) {
      return;
    }

    const existingOverflow = right.querySelector<HTMLElement>('.mfv-toolbar-overflow');
    if (existingOverflow) {
      const menu = existingOverflow.querySelector<HTMLElement>('.mfv-toolbar-menu');
      Array.from(menu?.children ?? []).forEach((child) => {
        if (child instanceof HTMLElement) {
          child.classList.remove('mfv-toolbar-menu-item');
        }
        right.insertBefore(child, existingOverflow);
      });
      existingOverflow.remove();
    }

    const actions = Array.from(right.children).filter((child): child is HTMLElement => child instanceof HTMLElement && !child.hidden);
    if (actions.length <= 1 || right.scrollWidth <= right.clientWidth + 1) {
      return;
    }

    const overflow = createElement('div', { className: 'mfv-toolbar-overflow' });
    const menu = createElement('div', {
      className: 'mfv-toolbar-menu',
      attrs: {
        role: 'menu'
      }
    });
    const trigger = this.bindButton('more', this.options.locale.more, () => {
      overflow.classList.toggle('is-open');
    });
    trigger.classList.add('mfv-toolbar-more');
    overflow.append(trigger, menu);
    right.appendChild(overflow);

    while (right.scrollWidth > right.clientWidth + 1) {
      const candidates = Array.from(right.children).filter((child): child is HTMLElement => child instanceof HTMLElement && !child.hidden && child !== overflow);
      const candidate = candidates[candidates.length - 1];
      if (!candidate) {
        break;
      }
      candidate.classList.add('mfv-toolbar-menu-item');
      menu.insertBefore(candidate, menu.firstChild);
    }

    if (!menu.firstChild) {
      overflow.remove();
    }
  }

  private renderLoading(): void {
    clearElement(this.content);
    const loading = createElement('div', { className: 'mfv-loading', text: this.options.locale.loading });
    this.content.appendChild(loading);
    this.renderToolbar();
  }

  private renderError(error: Error): void {
    clearElement(this.content);
    const wrapper = createElement('div', { className: 'mfv-empty' });
    const detail = createElement('pre', {
      className: 'mfv-error-detail',
      text: error.stack || `${error.name}: ${error.message}`
    });
    wrapper.append(
      createElement('div', { className: 'mfv-empty-badge', text: '!' }),
      createElement('div', { className: 'mfv-empty-title', text: this.options.locale.error }),
      createElement('div', { className: 'mfv-empty-message', text: error.message }),
      detail
    );
    this.content.appendChild(wrapper);
    this.renderToolbar();
  }

  private renderEmpty(): void {
    clearElement(this.content);
    const wrapper = createElement('div', { className: 'mfv-empty' });
    wrapper.append(
      createElement('div', { className: 'mfv-empty-badge', text: '+' }),
      createElement('div', { className: 'mfv-empty-message', text: this.options.locale.unsupported })
    );
    this.content.appendChild(wrapper);
  }

  private setZoom(zoom: number): void {
    if (this.destroyed || !this.state.canZoom || !Number.isFinite(zoom)) return;
    const nextZoom = clamp(zoom, this.options.minZoom, this.options.maxZoom);
    if (nextZoom === this.state.zoom) {
      return;
    }
    this.updateState({ zoom: nextZoom });
    this.options.onZoomChange?.(nextZoom);
    void this.renderCurrentFile();
  }

  private setRotate(rotate: number): void {
    if (this.destroyed || !this.state.canRotate || !Number.isFinite(rotate)) return;
    const nextRotate = ((rotate % 360) + 360) % 360;
    this.updateState({ rotate: nextRotate });
    this.options.onRotateChange?.(nextRotate);
    void this.renderCurrentFile();
  }

  private fitWidth(): void {
    if (this.destroyed || !this.state.canFitWidth || this.state.loading) return;
    const page = this.content.querySelector<HTMLElement>('.mfv-pdf-page, .mfv-word, .mfv-markdown, .mfv-text, .mfv-code, .mfv-excel-table, .mfv-image');
    if (!page) {
      this.setZoom(1);
      return;
    }

    const padding = getComputedStyle(this.content);
    const viewportWidth = this.viewport.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight);
    const pageWidth = page.getBoundingClientRect().width;
    if (pageWidth > 0) {
      this.setZoom(clamp(viewportWidth / pageWidth * this.state.zoom, this.options.minZoom, this.options.maxZoom));
    }
  }

  private async setFullscreen(enabled?: boolean): Promise<void> {
    if (this.destroyed || !this.state.canFullscreen) return;
    const shouldEnter = enabled ?? !this.state.fullscreen;
    if (shouldEnter && !document.fullscreenElement) {
      await this.root.requestFullscreen?.();
      this.updateState({ fullscreen: true });
      return;
    }

    if (!shouldEnter && document.fullscreenElement === this.root) {
      await document.exitFullscreen?.();
      this.updateState({ fullscreen: false });
    }
  }

  private handleFullscreenChange = (): void => {
    this.updateState({ fullscreen: document.fullscreenElement === this.root });
  };

  private handleDocumentClick = (event: MouseEvent): void => {
    if (this.toolbar.contains(event.target as Node)) {
      return;
    }
    this.toolbar.querySelector<HTMLElement>('.mfv-toolbar-overflow.is-open')?.classList.remove('is-open');
  };

  private async download(filename?: string): Promise<void> {
    if (!this.file || !this.state.canDownload || this.destroyed) {
      return;
    }

    if (this.file.url) {
      downloadUrl(this.file.url, filename ?? this.file.name);
      return;
    }

    if (typeof this.file.source === 'string') {
      downloadUrl(this.file.source, filename ?? this.file.name);
    }
  }

  private print(): void {
    if (!this.file || !this.state.canPrint || this.state.loading || this.destroyed) {
      return;
    }

    const frame = createElement('iframe', {
      className: 'mfv-print-frame',
      attrs: { title: 'print' }
    });
    frame.addEventListener('load', () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 1000);
    }, { once: true });
    if (this.file.kind === 'pdf' || this.file.kind === 'image' || this.file.kind === 'html') {
      frame.src = this.file.url ?? String(this.file.source);
    } else {
      // noopener window.open() returns null in browsers. A local print frame also
      // avoids losing table/code styles when opening the print view.
      const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
        .map(element => element.outerHTML).join('');
      const content = this.content.cloneNode(true) as HTMLElement;
      clearHighlights(content);
      frame.srcdoc = `<!doctype html><html><head><title>${escapeHtml(this.file.name)}</title>${styles}</head><body>${content.innerHTML}</body></html>`;
    }
    document.body.appendChild(frame);
  }

  private setSheet(sheetName: string): void {
    if (this.destroyed || this.state.kind !== 'excel') return;
    this.updateState({ activeSheet: sheetName });
    this.options.onSheetChange?.(sheetName);
    void this.renderCurrentFile();
  }

  private updateState(patch: Partial<ViewerState>): void {
    if (this.destroyed) return;
    const next = { ...this.state, ...patch };
    const capabilities = next.error || !this.file
      ? contentCapabilities(this.content)
      : next.loading ? undefined : contentCapabilities(this.content, this.file);
    patch = {
      ...patch,
      ...capabilities,
      ...(capabilities ? { canPrint: capabilities.canPrint && this.options.printable } : {}),
      canDownload: Boolean(this.file && this.options.downloadable),
      canFullscreen: Boolean(document.fullscreenEnabled && this.root.requestFullscreen)
    };
    if (Object.entries(patch).every(([key, value]) => this.state[key as keyof ViewerState] === value)) return;
    const previous = this.state;
    this.state = {
      ...this.state,
      ...patch
    };
    this.renderToolbar();
    if (previous.currentPage !== this.state.currentPage && this.state.currentPage !== undefined) {
      this.options.onPageChange?.(this.state.currentPage);
    }
    if (JSON.stringify(previous.search) !== JSON.stringify(this.state.search)) {
      this.options.onSearchChange?.({ ...this.state.search });
    }
    this.options.onStateChange?.(this.snapshot());
    this.listeners.forEach(listener => listener(this.snapshot()));
  }

  private snapshot(): ViewerState {
    return { ...this.state, file: this.state.file ? { ...this.state.file } : undefined, search: { ...this.state.search } };
  }

  private goToPage(page: number | string): void {
    if (this.destroyed || this.state.kind !== 'pdf' || (typeof page === 'string' && !page.trim())) return;
    const value = typeof page === 'string' ? Number(page) : page;
    if (!Number.isFinite(value)) return;
    if (this.rendering || this.state.loading) {
      this.pendingPage = Math.trunc(value);
      return;
    }
    if (!this.state.canPaginate || !this.state.pageCount) return;
    const next = clamp(Math.trunc(value), 1, this.state.pageCount);
    const element = this.content.querySelector<HTMLElement>(`.mfv-pdf-page[data-page="${next}"]`);
    if (!element) return;
    this.scrollToElement(element, false);
    this.updateState({ currentPage: next });
  }

  private scrollToElement(element: HTMLElement, center = true): void {
    const frame = element.ownerDocument.defaultView?.frameElement;
    if (frame instanceof HTMLElement) {
      const rect = element.getBoundingClientRect();
      const view = element.ownerDocument.defaultView!;
      view.scrollBy(rect.left - view.innerWidth / 2, rect.top - view.innerHeight / 2);
      this.scrollToElement(frame, center);
      return;
    }
    // Scroll the viewer only, without moving the host application's page.
    const rect = element.getBoundingClientRect();
    const view = this.viewport.getBoundingClientRect();
    this.viewport.scrollTop += rect.top - view.top - (center ? (this.viewport.clientHeight - rect.height) / 2 : 0);
    if (center) this.viewport.scrollLeft += rect.left - view.left - (this.viewport.clientWidth - rect.width) / 2;
  }

  private handleScroll = (): void => {
    if (this.scrollFrame || this.rendering || !this.state.canPaginate) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      this.trackCurrentPage();
    });
  };

  private observePages(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.pageObserver = new IntersectionObserver(() => this.handleScroll(), { root: this.viewport, threshold: [0, 0.25, 0.5, 0.75, 1] });
    this.content.querySelectorAll('.mfv-pdf-page').forEach(page => this.pageObserver!.observe(page));
  }

  private trackCurrentPage(): void {
    if (this.destroyed || this.rendering || !this.state.canPaginate) return;
    const view = this.viewport.getBoundingClientRect();
    let best = 0;
    let currentPage = this.state.currentPage;
    this.content.querySelectorAll<HTMLElement>('.mfv-pdf-page').forEach(page => {
      const rect = page.getBoundingClientRect();
      const visible = Math.max(0, Math.min(rect.bottom, view.bottom) - Math.max(rect.top, view.top));
      if (visible > best) {
        best = visible;
        currentPage = Number(page.dataset.page);
      }
    });
    if (currentPage !== this.state.currentPage) this.updateState({ currentPage });
  }

  private searchRoots(): HTMLElement[] {
    const roots = Array.from(this.content.querySelectorAll<HTMLElement>(
      '.mfv-pdf-text-layer, .mfv-word, .mfv-markdown, .mfv-text, .mfv-code, .mfv-excel-table tbody td'
    ));
    this.content.querySelectorAll<HTMLIFrameElement>('.mfv-html').forEach(frame => {
      try {
        const body = frame.contentDocument?.body;
        if (body) {
          if (!frame.contentDocument!.getElementById('mfv-search-style')) {
            const style = frame.contentDocument!.createElement('style');
            style.id = 'mfv-search-style';
            style.textContent = 'mark.mfv-search-highlight{display:inline;position:static;padding:0;margin:0;border:0;border-radius:2px;color:inherit;background:#fff0a0;font:inherit;line-height:inherit}mark.mfv-search-highlight.is-active{background:#ffbd66;box-shadow:0 0 0 1px rgb(196 111 0 / 65%)}';
            frame.contentDocument!.head.append(style);
          }
          roots.push(body);
        }
      } catch {
        // A custom renderer may use a cross-origin frame; it cannot expose searchable DOM.
      }
    });
    return roots;
  }

  private clearSearchHighlights(): void {
    clearHighlights(this.content);
    this.searchRoots().forEach(root => clearHighlights(root));
  }

  private search(query: string, options: SearchOptions = {}): ViewerSearchState {
    if (this.destroyed) return { ...this.state.search };
    this.clearSearchHighlights();
    this.matches = [];
    this.updateState({ search: { query: this.state.canSearch ? query : '', total: 0, current: 0, caseSensitive: options.caseSensitive ?? false } });
    if (!this.rendering) this.rebuildSearch(true);
    return { ...this.state.search };
  }

  private rebuildSearch(scroll: boolean): void {
    this.clearSearchHighlights();
    const search = this.state.search;
    this.matches = this.state.canSearch ? highlightText(this.searchRoots(), search.query, search) : [];
    const current = this.matches.length ? clamp(search.current || 1, 1, this.matches.length) : 0;
    this.updateState({ search: { ...search, total: this.matches.length, current } });
    if (current) this.activateMatch(current - 1, scroll);
  }

  private activateMatch(index: number, scroll = true): void {
    if (!this.matches.length || this.destroyed) return;
    const previous = this.matches[this.state.search.current - 1];
    previous?.elements.forEach(element => element.classList.remove('is-active'));
    const next = ((index % this.matches.length) + this.matches.length) % this.matches.length;
    const match = this.matches[next];
    match.elements.forEach(element => element.classList.add('is-active'));
    if (scroll) this.scrollToElement(match.elements[0]);
    this.updateState({
      search: { ...this.state.search, current: next + 1 },
      ...(scroll && match.page ? { currentPage: match.page } : {})
    });
  }

  private applyRootOptions(): void {
    this.watermark.update(this.options.watermark);
    const theme = this.options.theme;
    const layout = this.options.layout;
    this.root.className = `${ROOT_CLASS} ${this.options.className}`.trim();
    this.root.dataset.layoutFit = layout.fit;
    setStyles(this.root, {
      width: formatSize(this.options.width),
      height: formatSize(this.options.height),
      '--mfv-content-padding': formatSize(layout.contentPadding),
      '--mfv-document-max-width': formatSize(layout.documentMaxWidth),
      '--mfv-background': theme.background,
      '--mfv-surface': theme.surface,
      '--mfv-border': theme.border,
      '--mfv-text': theme.text,
      '--mfv-muted-text': theme.mutedText,
      '--mfv-primary': theme.primary,
      '--mfv-toolbar-background': theme.toolbarBackground,
      '--mfv-toolbar-text': theme.toolbarText,
      '--mfv-accent': theme.accent,
      ...this.options.style
    });
  }
}

export function createViewer(target: HTMLElement | string, options: MultiFileViewerOptions = {}): ViewerApi {
  const viewer = new MultiFileViewer(target, options);
  return viewer.api;
}

function mergeToolbar(previous: RequiredViewerOptions['toolbar'], next: MultiFileViewerOptions['toolbar']): MultiFileViewerOptions['toolbar'] {
  if (next === undefined) {
    return previous;
  }
  if (typeof next === 'boolean') {
    return next;
  }
  return {
    ...previous,
    ...next
  };
}

function mergeLocale(previous: RequiredViewerOptions['locale'], next: MultiFileViewerOptions['locale']): MultiFileViewerOptions['locale'] {
  if (next === undefined) {
    return previous;
  }
  if (typeof next === 'string') {
    return next;
  }
  return {
    ...previous,
    ...next
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function emptySearch(): ViewerSearchState {
  return { query: '', total: 0, current: 0, caseSensitive: false };
}

function renderOptionsKey(options: RequiredViewerOptions): string {
  return JSON.stringify([options.width, options.height, options.layout, options.pdf, options.word, options.excel, options.code]);
}

function sameFile(left: ViewerFile | FileSource, right?: ViewerFile | FileSource): boolean {
  if (left === right) return true;
  if (left && right && typeof left === 'object' && typeof right === 'object' && 'source' in left && 'source' in right) {
    return left.source === right.source && left.name === right.name && left.type === right.type && left.mimeType === right.mimeType;
  }
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

import type { RequiredViewerOptions, ViewerApi, ViewerState } from '../types';
import { createElement, makeButton } from '../utils/dom';
import { renderIcon, type IconName } from '../utils/icons';

type ContentAction = 'zoom' | 'rotate' | 'fitWidth' | 'reset' | 'print' | 'download' | 'fullscreen';
const capabilityKeys = {
  zoom: 'canZoom', rotate: 'canRotate', fitWidth: 'canFitWidth', reset: 'canReset',
  print: 'canPrint', download: 'canDownload', fullscreen: 'canFullscreen'
} as const;

/** Keep inputs mounted during state changes so typing, focus and IME composition survive. */
export class Toolbar {
  private key = '';
  private filename?: HTMLElement;
  private pageGroup?: HTMLElement;
  private pageInput?: HTMLInputElement;
  private pageCount?: HTMLElement;
  private zoomInput?: HTMLInputElement;
  private searchGroup?: HTMLElement;
  private searchInput?: HTMLInputElement;
  private searchCount?: HTMLElement;
  private previous?: HTMLButtonElement;
  private next?: HTMLButtonElement;
  private clear?: HTMLButtonElement;
  private fullscreen?: HTMLButtonElement;
  private actions = new Map<ContentAction, HTMLElement>();
  private actionGroup?: HTMLElement;

  constructor(private container: HTMLElement, private api: ViewerApi) {}

  update(options: RequiredViewerOptions, state: ViewerState): void {
    const key = JSON.stringify([options.toolbar, options.locale, options.downloadable, options.printable]);
    if (this.key !== key) {
      this.key = key;
      this.build(options);
    }
    this.actions.forEach((element, action) => {
      element.hidden = !state[capabilityKeys[action]];
      element.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button').forEach(control => {
        control.disabled = state.loading;
      });
      if (element instanceof HTMLButtonElement) {
        element.disabled = state.loading && action !== 'download' && action !== 'fullscreen';
      }
    });
    const zoomOut = this.actions.get('zoom')?.querySelector<HTMLButtonElement>('[data-action="zoomOut"]');
    const zoomIn = this.actions.get('zoom')?.querySelector<HTMLButtonElement>('[data-action="zoomIn"]');
    if (zoomOut) zoomOut.disabled = state.loading || state.zoom <= options.minZoom;
    if (zoomIn) zoomIn.disabled = state.loading || state.zoom >= options.maxZoom;
    if (this.actionGroup) {
      this.actionGroup.hidden = !Array.from(this.actions.values()).some(element => !element.hidden)
        && !(options.toolbar.pageNavigation && state.canPaginate);
    }
    if (this.filename) {
      this.filename.textContent = state.file?.name ?? options.filename ?? '';
      this.filename.title = this.filename.textContent;
    }
    if (this.pageGroup && this.pageInput && this.pageCount) {
      this.pageGroup.hidden = !state.canPaginate;
      this.pageInput.max = String(state.pageCount ?? 1);
      this.pageInput.disabled = state.loading;
      if (document.activeElement !== this.pageInput) this.pageInput.value = String(state.currentPage ?? 1);
      this.pageCount.textContent = `/ ${state.pageCount ?? 0} ${options.locale.page}`;
    }
    if (this.zoomInput && document.activeElement !== this.zoomInput) {
      this.zoomInput.value = `${Math.round(state.zoom * 100)}%`;
    }
    if (this.searchGroup && this.searchInput && this.searchCount) {
      this.searchGroup.hidden = !state.canSearch;
      this.searchInput.disabled = state.loading;
      if (this.searchInput.value !== state.search.query) this.searchInput.value = state.search.query;
      this.searchCount.textContent = state.search.query ? `${state.search.current}/${state.search.total}` : '';
      this.searchCount.title = state.search.query && !state.search.total ? options.locale.noMatches : '';
      if (this.previous) this.previous.disabled = state.loading || !state.search.total;
      if (this.next) this.next.disabled = state.loading || !state.search.total;
      if (this.clear) this.clear.hidden = !state.search.query;
    }
    if (this.fullscreen) {
      const label = state.fullscreen ? options.locale.exitFullscreen : options.locale.fullscreen;
      this.fullscreen.innerHTML = renderIcon(state.fullscreen ? 'exitFullscreen' : 'fullscreen');
      this.fullscreen.title = label;
      this.fullscreen.setAttribute('aria-label', label);
    }
  }

  private button(icon: IconName, label: string, handler: () => void): HTMLButtonElement {
    const button = makeButton(renderIcon(icon), label, 'mfv-toolbar-button mfv-icon-button', true);
    button.dataset.action = icon;
    button.addEventListener('click', handler);
    return button;
  }

  private build(options: RequiredViewerOptions): void {
    this.container.replaceChildren();
    this.filename = this.pageGroup = this.pageCount = this.searchGroup = this.searchCount = undefined;
    this.pageInput = this.zoomInput = this.searchInput = undefined;
    this.previous = this.next = this.clear = this.fullscreen = undefined;
    this.actions.clear();
    const { toolbar, locale } = options;
    this.container.dataset.variant = toolbar.variant;
    const title = createElement('div', { className: 'mfv-toolbar-group mfv-toolbar-title' });
    title.hidden = !toolbar.filename;
    this.filename = createElement('div', { className: 'mfv-file-name' });
    title.append(this.filename);
    const actions = createElement('div', { className: 'mfv-toolbar-group mfv-toolbar-actions' });
    this.actionGroup = actions;
    const appendAction = (action: ContentAction, element: HTMLElement) => {
      element.dataset.action = action;
      this.actions.set(action, element);
      actions.append(element);
    };

    if (toolbar.pageNavigation) {
      this.pageGroup = createElement('div', { className: 'mfv-toolbar-control mfv-toolbar-pages' });
      this.pageInput = createElement('input', {
        className: 'mfv-page-input',
        attrs: { type: 'number', min: '1', step: '1', 'aria-label': locale.page }
      });
      const commitPage = () => {
        this.api.goToPage(this.pageInput!.value);
        this.pageInput!.value = String(this.api.getState().currentPage ?? 1);
      };
      this.pageInput.addEventListener('change', commitPage);
      this.pageInput.addEventListener('blur', commitPage);
      this.pageInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commitPage();
          this.pageInput!.blur();
        }
        if (event.key === 'Escape') {
          this.pageInput!.value = String(this.api.getState().currentPage ?? 1);
          this.pageInput!.blur();
        }
      });
      this.pageCount = createElement('span');
      this.pageGroup.append(this.pageInput, this.pageCount);
      actions.append(this.pageGroup);
    }
    if (toolbar.zoom) {
      const group = createElement('div', { className: 'mfv-toolbar-control mfv-toolbar-zoom' });
      this.zoomInput = createElement('input', {
        className: 'mfv-zoom-value mfv-zoom-input',
        attrs: { type: 'text', inputmode: 'decimal', 'aria-label': `${locale.zoomIn} (%)` }
      });
      this.zoomInput.addEventListener('change', () => {
        const value = Number(this.zoomInput!.value.replace('%', '').trim());
        if (value > 0) this.api.setZoom(value / 100);
        this.zoomInput!.value = `${Math.round(this.api.getState().zoom * 100)}%`;
      });
      this.zoomInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') this.zoomInput!.blur();
        if (event.key === 'Escape') {
          this.zoomInput!.value = `${Math.round(this.api.getState().zoom * 100)}%`;
          this.zoomInput!.blur();
        }
      });
      group.append(
        this.button('zoomOut', locale.zoomOut, () => this.api.zoomOut()),
        this.zoomInput,
        this.button('zoomIn', locale.zoomIn, () => this.api.zoomIn())
      );
      appendAction('zoom', group);
    }
    if (toolbar.fitWidth) {
      const button = this.button('fitWidth', locale.fitWidth, () => this.api.fitWidth());
      if (toolbar.variant === 'compact') {
        button.classList.remove('mfv-icon-button');
        button.append(createElement('span', { text: locale.fitWidth }));
      }
      appendAction('fitWidth', button);
    }
    if (toolbar.rotate) appendAction('rotate', this.button('rotate', locale.rotate, () => this.api.rotate()));
    if (toolbar.reset) appendAction('reset', this.button('reset', locale.reset, () => this.api.reset()));
    if (toolbar.print && options.printable) appendAction('print', this.button('print', locale.print, () => this.api.print()));
    if (toolbar.download && options.downloadable) appendAction('download', this.button('download', locale.download, () => void this.api.download()));
    if (toolbar.fullscreen) {
      this.fullscreen = this.button('fullscreen', locale.fullscreen, () => void this.api.fullscreen());
      appendAction('fullscreen', this.fullscreen);
    }
    this.container.append(title, actions);

    if (toolbar.search) {
      this.searchGroup = createElement('div', { className: 'mfv-toolbar-control mfv-toolbar-search' });
      this.searchInput = createElement('input', {
        className: 'mfv-search-input',
        attrs: { type: 'search', placeholder: locale.search, 'aria-label': locale.search }
      });
      let composing = false;
      const search = () => this.api.search(this.searchInput!.value);
      this.searchInput.addEventListener('compositionstart', () => { composing = true; });
      this.searchInput.addEventListener('compositionend', () => { composing = false; search(); });
      this.searchInput.addEventListener('input', () => { if (!composing) search(); });
      this.searchInput.addEventListener('keydown', event => {
        if (event.isComposing || composing) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          if (event.shiftKey) this.api.previousMatch();
          else this.api.nextMatch();
        } else if (event.key === 'Escape') {
          this.api.clearSearch();
        }
      });
      this.searchCount = createElement('span', { className: 'mfv-search-count', attrs: { 'aria-live': 'polite' } });
      this.previous = this.button('previous', locale.previousMatch, () => this.api.previousMatch());
      this.next = this.button('next', locale.nextMatch, () => this.api.nextMatch());
      this.clear = this.button('close', locale.clearSearch, () => this.api.clearSearch());
      this.searchGroup.append(this.searchInput, this.searchCount, this.previous, this.next, this.clear);
      this.container.append(this.searchGroup);
    }
  }
}

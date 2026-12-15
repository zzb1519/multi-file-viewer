import { createElement as createReactElement, forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { MultiFileViewer } from './core/MultiFileViewer';
import type { MultiFileViewerOptions, ViewerApi, ViewerStateListener } from './types';
import './style.css';

export interface MultiFileViewerReactProps extends MultiFileViewerOptions {
  containerClassName?: string;
  containerStyle?: CSSProperties;
}

export type MultiFileViewerReactRef = ViewerApi;

export const MultiFileViewerReact = forwardRef<MultiFileViewerReactRef, MultiFileViewerReactProps>((props, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<MultiFileViewer | null>(null);
  const apiRef = useRef<ViewerApi | null>(null);
  const subscriptions = useRef(new Set<ViewerStateListener>());
  const refApi = useMemo<ViewerApi>(() => ({
    setFile: (...args) => {
      const api = apiRef.current;
      if (!api) {
        return Promise.reject(new Error('MultiFileViewerReact is not mounted yet.'));
      }
      return api.setFile(...args);
    },
    getState: () => apiRef.current?.getState() ?? {
      kind: props.type ?? 'unknown',
      loading: false,
      zoom: props.initialZoom ?? 1,
      rotate: 0,
      fullscreen: false,
      canPaginate: false,
      canSearch: false,
      canZoom: false,
      canRotate: false,
      canFitWidth: false,
      canReset: false,
      canPrint: false,
      canDownload: false,
      canFullscreen: false,
      search: { query: '', total: 0, current: 0, caseSensitive: false }
    },
    subscribe: listener => {
      subscriptions.current.add(listener);
      if (apiRef.current) listener(apiRef.current.getState());
      return () => { subscriptions.current.delete(listener); };
    },
    goToPage: page => apiRef.current?.goToPage(page),
    nextPage: () => apiRef.current?.nextPage(),
    previousPage: () => apiRef.current?.previousPage(),
    search: (query, options) => apiRef.current?.search(query, options) ?? { query, total: 0, current: 0, caseSensitive: options?.caseSensitive ?? false },
    nextMatch: () => apiRef.current?.nextMatch(),
    previousMatch: () => apiRef.current?.previousMatch(),
    clearSearch: () => apiRef.current?.clearSearch(),
    zoomIn: () => apiRef.current?.zoomIn(),
    zoomOut: () => apiRef.current?.zoomOut(),
    setZoom: (zoom) => apiRef.current?.setZoom(zoom),
    rotate: (degrees) => apiRef.current?.rotate(degrees),
    reset: () => apiRef.current?.reset(),
    fitWidth: () => apiRef.current?.fitWidth(),
    fullscreen: (enabled) => apiRef.current?.fullscreen(enabled) ?? Promise.resolve(),
    download: (filename) => apiRef.current?.download(filename) ?? Promise.resolve(),
    print: () => apiRef.current?.print(),
    setSheet: (sheetName) => apiRef.current?.setSheet(sheetName),
    setWatermark: watermark => apiRef.current?.setWatermark(watermark),
    destroy: () => apiRef.current?.destroy()
  }), []);

  useImperativeHandle(ref, () => refApi, [refApi]);

  useEffect(() => {
    if (!containerRef.current || viewerRef.current) {
      return;
    }

    const viewer = new MultiFileViewer(containerRef.current, { ...props, onReady: undefined });
    viewerRef.current = viewer;
    apiRef.current = viewer.api;
    // One forwarding subscription also covers listeners registered before passive effects
    // and remounts performed by React StrictMode.
    const unsubscribe = viewer.api.subscribe(state => {
      subscriptions.current.forEach(listener => listener({ ...state, search: { ...state.search } }));
    });
    props.onReady?.(viewer.api);

    return () => {
      viewer.destroy();
      unsubscribe();
      viewerRef.current = null;
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewerRef.current?.setOptions(props);
  });

  return createReactElement('div', {
    ref: containerRef,
    className: props.containerClassName,
    style: props.containerStyle
  });
});

MultiFileViewerReact.displayName = 'MultiFileViewerReact';

export { createViewer, MultiFileViewer } from './core';
export type {
  CodeOptions,
  ExcelOptions,
  FileKind,
  FileSource,
  LocaleName,
  MultiFileViewerOptions,
  PdfOptions,
  SearchOptions,
  ToolbarConfig,
  ToolbarRenderer,
  ViewerApi,
  ViewerFile,
  ViewerLocale,
  ViewerRenderer,
  ViewerSearchState,
  ViewerState,
  ViewerStateListener,
  ViewerTheme,
  WatermarkOptions,
  WordOptions
} from './types';

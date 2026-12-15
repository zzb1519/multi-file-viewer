export type FileKind =
  | 'pdf'
  | 'word'
  | 'excel'
  | 'markdown'
  | 'code'
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'html'
  | 'unknown';

export type LocaleName = 'zh-CN' | 'en-US' | 'en';

export type FileSource = string | File | Blob | ArrayBuffer | Uint8Array;

export interface ViewerFile {
  source: FileSource;
  name?: string;
  type?: FileKind;
  mimeType?: string;
}

export interface ViewerTheme {
  background?: string;
  surface?: string;
  border?: string;
  text?: string;
  mutedText?: string;
  primary?: string;
  toolbarBackground?: string;
  toolbarText?: string;
  accent?: string;
}

export interface ToolbarConfig {
  visible?: boolean;
  variant?: 'default' | 'compact';
  filename?: boolean;
  pageNavigation?: boolean;
  search?: boolean;
  zoom?: boolean;
  rotate?: boolean;
  download?: boolean;
  print?: boolean;
  fullscreen?: boolean;
  fitWidth?: boolean;
  reset?: boolean;
}

export interface ExcelOptions {
  sheetName?: string;
  maxRows?: number;
  maxColumns?: number;
  autoFit?: boolean;
  wrapText?: boolean;
  minColumnWidth?: number;
  maxColumnWidth?: number;
  rowHeight?: number | 'auto';
  allowManualResize?: boolean;
}

export interface PdfOptions {
  pageGap?: number;
  renderTextLayer?: boolean;
}

/** Repeated preview overlay; does not modify downloaded or printed files. Dimensions are CSS pixels. */
export interface WatermarkOptions {
  enabled?: boolean;
  /** A string (newlines supported), or one string per line. */
  text?: string | string[];
  color?: string;
  opacity?: number;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string | number;
  rotate?: number;
  /** Text area before rotation. Increase for long text. */
  width?: number;
  height?: number;
  /** Horizontal and vertical spacing between tiles. */
  gap?: [number, number];
}

export interface CodeOptions {
  language?: string;
  showLineNumbers?: boolean;
}

export interface WordOptions {
  includeDefaultStyleMap?: boolean;
}

export type ViewerLayoutFit = 'natural' | 'width' | 'contain';

export interface ViewerLayoutOptions {
  fit?: ViewerLayoutFit;
  documentMaxWidth?: string | number;
  contentPadding?: string | number;
}

export interface ViewerLocale {
  loading?: string;
  unsupported?: string;
  zoomIn?: string;
  zoomOut?: string;
  rotate?: string;
  download?: string;
  print?: string;
  fullscreen?: string;
  exitFullscreen?: string;
  fitWidth?: string;
  reset?: string;
  more?: string;
  sheet?: string;
  page?: string;
  error?: string;
  search?: string;
  previousMatch?: string;
  nextMatch?: string;
  clearSearch?: string;
  noMatches?: string;
}

export interface SearchOptions {
  caseSensitive?: boolean;
}

export interface ViewerSearchState {
  query: string;
  total: number;
  /** One-based result number; zero when there is no active result. */
  current: number;
  caseSensitive: boolean;
}

export type ViewerStateListener = (state: ViewerState) => void;

/** Called once per mount. Use api.subscribe() for updates; return a cleanup function. */
export type ToolbarRenderer = (container: HTMLElement, api: ViewerApi) => void | (() => void);

export interface MultiFileViewerOptions {
  file?: ViewerFile | FileSource;
  filename?: string;
  type?: FileKind;
  className?: string;
  style?: Record<string, string | number>;
  width?: string | number;
  height?: string | number;
  layout?: ViewerLayoutOptions;
  theme?: ViewerTheme;
  toolbar?: boolean | ToolbarConfig;
  renderToolbar?: ToolbarRenderer;
  watermark?: boolean | WatermarkOptions;
  language?: LocaleName;
  locale?: LocaleName | ViewerLocale;
  initialZoom?: number;
  minZoom?: number;
  maxZoom?: number;
  zoomStep?: number;
  downloadable?: boolean;
  printable?: boolean;
  excel?: ExcelOptions;
  pdf?: PdfOptions;
  code?: CodeOptions;
  word?: WordOptions;
  requestHeaders?: HeadersInit;
  requestMode?: RequestMode;
  requestCredentials?: RequestCredentials;
  requestCache?: RequestCache;
  referrerPolicy?: ReferrerPolicy;
  crossOrigin?: 'anonymous' | 'use-credentials';
  withCredentials?: boolean;
  renderers?: ViewerRenderer[];
  onReady?: (api: ViewerApi) => void;
  onLoad?: (state: ViewerState) => void;
  onError?: (error: Error) => void;
  onZoomChange?: (zoom: number) => void;
  onRotateChange?: (rotate: number) => void;
  onSheetChange?: (sheetName: string) => void;
  onStateChange?: ViewerStateListener;
  onPageChange?: (page: number) => void;
  onSearchChange?: (search: ViewerSearchState) => void;
}

export interface ViewerState {
  file?: NormalizedFile;
  kind: FileKind;
  loading: boolean;
  error?: Error;
  zoom: number;
  rotate: number;
  fullscreen: boolean;
  activeSheet?: string;
  pageCount?: number;
  currentPage?: number;
  canPaginate: boolean;
  canSearch: boolean;
  /** Available actions for the current rendered file, independent of toolbar visibility. */
  canZoom: boolean;
  canRotate: boolean;
  canFitWidth: boolean;
  canReset: boolean;
  canPrint: boolean;
  canDownload: boolean;
  canFullscreen: boolean;
  search: ViewerSearchState;
}

export interface ViewerApi {
  setFile: (file: ViewerFile | FileSource, options?: { filename?: string; type?: FileKind }) => Promise<void>;
  getState: () => ViewerState;
  /** Immediately emits a snapshot. Returns an unsubscribe function. */
  subscribe: (listener: ViewerStateListener) => () => void;
  /** One-based PDF page. Accepts numeric input strings; ignores blank/invalid values. */
  goToPage: (page: number | string) => void;
  nextPage: () => void;
  previousPage: () => void;
  search: (query: string, options?: SearchOptions) => ViewerSearchState;
  nextMatch: () => void;
  previousMatch: () => void;
  clearSearch: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  setZoom: (zoom: number) => void;
  rotate: (degrees?: number) => void;
  reset: () => void;
  fitWidth: () => void;
  fullscreen: (enabled?: boolean) => Promise<void>;
  download: (filename?: string) => Promise<void>;
  print: () => void;
  setSheet: (sheetName: string) => void;
  /** Replace watermark settings without reloading the document. false removes the overlay. */
  setWatermark: (watermark: boolean | WatermarkOptions) => void;
  destroy: () => void;
}

export interface NormalizedFile {
  source: FileSource;
  url?: string;
  name: string;
  extension: string;
  mimeType?: string;
  kind: FileKind;
  blob?: Blob;
  arrayBuffer?: ArrayBuffer;
  revokeUrl?: boolean;
}

export interface LoadedFile extends NormalizedFile {
  text?: string;
}

export interface RendererContext {
  file: LoadedFile;
  state: ViewerState;
  options: RequiredViewerOptions;
  setState: (patch: Partial<ViewerState>) => void;
  setSheet: (sheetName: string) => void;
  /** Aborted when this render is superseded, the file changes, or the viewer is destroyed. */
  signal?: AbortSignal;
}

export interface ViewerRenderer {
  kind: FileKind | FileKind[];
  render: (container: HTMLElement, context: RendererContext) => void | Promise<void>;
  destroy?: () => void;
}

export type ResolvedToolbarConfig = Required<ToolbarConfig>;
export type ResolvedViewerTheme = Required<ViewerTheme>;
export type ResolvedViewerLocale = Required<ViewerLocale>;
export type ResolvedExcelOptions = Required<Omit<ExcelOptions, 'sheetName'>> & Pick<ExcelOptions, 'sheetName'>;
export type ResolvedPdfOptions = Required<PdfOptions>;
export type ResolvedCodeOptions = Required<Omit<CodeOptions, 'language'>> & Pick<CodeOptions, 'language'>;
export type ResolvedWordOptions = Required<WordOptions>;
export type ResolvedViewerLayoutOptions = Required<ViewerLayoutOptions>;

export type RequiredViewerOptions = Omit<
  Required<MultiFileViewerOptions>,
  | 'file'
  | 'filename'
  | 'type'
  | 'style'
  | 'layout'
  | 'theme'
  | 'toolbar'
  | 'language'
  | 'locale'
  | 'excel'
  | 'pdf'
  | 'code'
  | 'word'
  | 'renderers'
  | 'onReady'
  | 'onLoad'
  | 'onError'
  | 'onZoomChange'
  | 'onRotateChange'
  | 'onSheetChange'
  | 'renderToolbar'
  | 'onStateChange'
  | 'onPageChange'
  | 'onSearchChange'
> & {
  file?: ViewerFile | FileSource;
  filename?: string;
  type?: FileKind;
  style?: Record<string, string | number>;
  layout: ResolvedViewerLayoutOptions;
  theme: ResolvedViewerTheme;
  toolbar: ResolvedToolbarConfig;
  renderToolbar?: ToolbarRenderer;
  language?: LocaleName;
  locale: ResolvedViewerLocale;
  excel: ResolvedExcelOptions;
  pdf: ResolvedPdfOptions;
  code: ResolvedCodeOptions;
  word: ResolvedWordOptions;
  renderers: ViewerRenderer[];
  onReady?: (api: ViewerApi) => void;
  onLoad?: (state: ViewerState) => void;
  onError?: (error: Error) => void;
  onZoomChange?: (zoom: number) => void;
  onRotateChange?: (rotate: number) => void;
  onSheetChange?: (sheetName: string) => void;
  onStateChange?: ViewerStateListener;
  onPageChange?: (page: number) => void;
  onSearchChange?: (search: ViewerSearchState) => void;
};

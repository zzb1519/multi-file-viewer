# multi-file-viewer

[中文文档](./README.zh-CN.md) | [GitHub](https://github.com/zzb1519/multi-file-viewer)


## Features

- React, Vue 3, and vanilla JavaScript adapters.
- Framework-safe entry points: React projects do not need Vue, and Vue projects do not need React.
- Native PDF, Excel/CSV/TSV, Word `.docx`, Markdown, code, text, HTML, image, video, and audio preview.
- Toolbar with Lucide icons: zoom, fit width, rotate, reset, download, fullscreen, and exit fullscreen. Narrow toolbars keep a stable title area and collapse extra actions into a more menu.
- Internationalization support. The default UI language is Chinese; English can be enabled with `locale: 'en-US'`.
- Layout strategy support: natural file size by default, optional width-fit or contain-fit rendering.
- Excel-like preview with bottom sheet tabs, sticky headers, auto-fit columns, wrapped text, manual column width resizing, manual row height resizing, hidden internal scrollbars, and partial cell style mapping.
- Remote URL loading options for headers, CORS mode, credentials, cache, referrer policy, and cross-origin behavior.
- Detailed inline error output when file loading or rendering fails.
- Custom theme, CSS overrides, and custom renderer extension.

## Installation

```bash
npm install multi-file-viewer
```

```bash
yarn add multi-file-viewer
```

## Import Paths

Use the framework-specific subpath in framework projects.

| Use case | Import path | Notes |
| --- | --- | --- |
| React | `multi-file-viewer/react` | Does not import Vue. |
| Vue 3 | `multi-file-viewer/vue` | Does not import React. |
| Vanilla/core API | `multi-file-viewer` | Exports only the core viewer, renderers, and types. |
| Styles | `multi-file-viewer/style.css` | Import once in your app. |

Do not import `MultiFileViewerReact` or `MultiFileViewerVue` from the root package. The root package is intentionally framework-neutral.

## TypeScript Module Resolution

`multi-file-viewer` publishes subpath declarations for `multi-file-viewer/react` and `multi-file-viewer/vue`. Version `0.1.3` also includes `typesVersions` fallbacks for projects that still use the classic `node` module resolution.

For Vite, React, Vue, and other modern bundler projects, this TypeScript setting is still recommended:

```json
{
  "compilerOptions": {
    "moduleResolution": "bundler",
    "module": "ESNext"
  }
}
```

If your project uses Node-style ESM resolution, use:

```json
{
  "compilerOptions": {
    "moduleResolution": "node16",
    "module": "Node16"
  }
}
```

## React Usage

```tsx
import { useRef } from 'react';
import { MultiFileViewerReact, type ViewerApi } from 'multi-file-viewer/react';
import 'multi-file-viewer/style.css';

export default function App() {
  const viewerRef = useRef<ViewerApi>(null);

  return (
    <MultiFileViewerReact
      ref={viewerRef}
      file={{ source: '/files/report.xlsx', name: 'report.xlsx' }}
      height={680}
      locale="en-US"
      excel={{
        autoFit: true,
        wrapText: true,
        allowManualResize: true,
        maxRows: 5000
      }}
    />
  );
}
```

## Vue 3 Usage

```vue
<template>
  <MultiFileViewerVue
    ref="viewer"
    :options="options"
    @ready="onReady"
  />
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { MultiFileViewerVue, type MultiFileViewerOptions, type ViewerApi } from 'multi-file-viewer/vue';
import 'multi-file-viewer/style.css';

const viewer = ref();

const options: MultiFileViewerOptions = {
  file: { source: '/files/spec.docx', name: 'spec.docx' },
  height: 680,
  locale: 'en-US'
};

function onReady(api: ViewerApi) {
  api.fitWidth();
}
</script>
```

## Vanilla JavaScript Usage

```ts
import { createViewer } from 'multi-file-viewer';
import 'multi-file-viewer/style.css';

const viewer = createViewer('#viewer', {
  file: '/files/readme.md',
  height: 640,
  locale: 'en-US'
});

viewer.zoomIn();
```

## Internationalization

The default UI language is Chinese.

```ts
createViewer('#viewer', {
  file: '/files/report.pdf'
});
```

Use English:

```ts
createViewer('#viewer', {
  file: '/files/report.pdf',
  locale: 'en-US'
});
```

Override selected labels:

```ts
createViewer('#viewer', {
  file: '/files/report.pdf',
  locale: {
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fullscreen: 'Enter fullscreen',
    exitFullscreen: 'Exit fullscreen'
  }
});
```

You can also use `language: 'en-US'` or `language: 'zh-CN'`. If both `language` and `locale` are provided, string `locale` wins as a language selector, while object `locale` is merged into the selected language.

## Remote URLs and CORS

When `file` is a remote URL, the library loads it with `fetch`. Cross-origin preview only works if the file server returns proper CORS headers such as `Access-Control-Allow-Origin`.

```ts
createViewer('#viewer', {
  file: {
    source: 'https://example.com/files/report.pdf',
    name: 'report.pdf'
  },
  requestMode: 'cors',
  requestCredentials: 'include',
  requestHeaders: {
    Authorization: 'Bearer token'
  },
  referrerPolicy: 'strict-origin-when-cross-origin'
});
```

## Supported Formats

| Type | Extensions |
| --- | --- |
| PDF | `.pdf` |
| Word | `.docx`; `.doc` shows a conversion notice |
| Excel | `.xlsx` `.xls` `.xlsm` `.csv` `.tsv` |
| Markdown | `.md` `.markdown` `.mdx` |
| Code | `.js` `.jsx` `.ts` `.tsx` `.json` `.css` `.py` `.go` `.rs` `.java` `.sql` and more |
| Text | `.txt` `.log` |
| HTML | `.html` `.htm` |
| Images | `.jpg` `.png` `.gif` `.webp` `.svg` `.bmp` `.tiff` and more |
| Media | `.mp4` `.webm` `.mov` `.mp3` `.wav` and more |

## Layout Strategy

The viewer container size is controlled by `width` and `height`. The file content uses its natural size by default, so large files can scroll and smaller files can stay centered.

```ts
createViewer('#viewer', {
  file: '/files/manual.pdf',
  width: '100%',
  height: 720,
  layout: {
    fit: 'natural',
    documentMaxWidth: 960,
    contentPadding: 16
  }
});
```

Use `layout.fit` when you want content to adapt to the container:

| Value | Description |
| --- | --- |
| `'natural'` | Default. Keep file/content natural size and scroll when needed. |
| `'width'` | Fit document-like content and PDFs to the available width. |
| `'contain'` | Fit media-like content and PDFs inside the available width and height. |

## Options

```ts
type MultiFileViewerOptions = {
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
  language?: 'zh-CN' | 'en-US' | 'en';
  locale?: 'zh-CN' | 'en-US' | 'en' | ViewerLocale;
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
  watermark?: boolean | WatermarkOptions;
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
};
```

### ViewerLayoutOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `fit` | `'natural' \| 'width' \| 'contain'` | `'natural'` | Content sizing strategy. |
| `documentMaxWidth` | `string \| number` | `960` | Max width for Word, Markdown, text, and code in natural mode. |
| `contentPadding` | `string \| number` | `16` | Padding around the rendered file area. |

### ToolbarConfig

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `visible` | `boolean` | `true` | Show or hide the toolbar. |
| `variant` | `'default' \| 'compact'` | `'default'` | Compact layout places actions left and search right. |
| `filename` | `boolean` | `true` | Show the file name. |
| `pageNavigation` | `boolean` | `true` | Show PDF current page, total pages and page input. |
| `search` | `boolean` | `true` | Show document search when text is available. |
| `zoom` | `boolean` | `true` | Show zoom controls and zoom percentage. |
| `rotate` | `boolean` | `true` | Show rotate button. |
| `download` | `boolean` | `true` | Show download button. |
| `print` | `boolean` | `false` | Show print button. |
| `fullscreen` | `boolean` | `true` | Show fullscreen/exit fullscreen button. |
| `fitWidth` | `boolean` | `true` | Show fit-width button. |
| `reset` | `boolean` | `true` | Show reset button. |

### ExcelOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `sheetName` | `string` | first sheet | Initial sheet name. |
| `maxRows` | `number` | `10000` | Maximum rendered row count. |
| `maxColumns` | `number` | `200` | Maximum rendered column count. |
| `autoFit` | `boolean` | `true` | Estimate column width from content. |
| `wrapText` | `boolean` | `true` | Wrap cell text. |
| `minColumnWidth` | `number` | `72` | Minimum column width. |
| `maxColumnWidth` | `number` | `360` | Maximum auto-fit column width. |
| `rowHeight` | `number \| 'auto'` | `'auto'` | Fixed or auto-estimated row height. |
| `allowManualResize` | `boolean` | `true` | Allow manual column and row resizing. |

### Other Compound Options

The package also exposes `ViewerFile`, `ViewerTheme`, `ViewerLocale`, `PdfOptions`, `CodeOptions`, `WordOptions`, `ViewerRenderer`, and `RendererContext` as TypeScript types. See [README.zh-CN.md](./README.zh-CN.md) for the full detailed table, or use editor IntelliSense from the exported declarations.

## Custom Toolbar, PDF Pages, and Document Search

Use the compact toolbar to place page navigation, zoom percentage and fit-width controls on the left, with document search on the right:

```ts
const viewer = createViewer('#viewer', {
  file: '/files/report.pdf',
  toolbar: {
    variant: 'compact',
    filename: false,
    pageNavigation: true,
    search: true,
    rotate: false,
    reset: false,
    download: false,
    fullscreen: false
  }
});
```

The percentage is editable (`125%` means `setZoom(1.25)`). Enter a page number to jump. Search supports literal text, case-insensitive matching by default, highlighted results, wraparound previous/next navigation, Enter / Shift+Enter, and Escape to clear. Chinese input composition is supported.

For complete control over markup and styling, set `toolbar: false` and render your own React/Vue/application toolbar outside the viewer. All controls are available through `ViewerApi`:

```ts
const unsubscribe = viewer.subscribe(state => {
  // Immediately receives a snapshot, then receives every state change.
  console.log(Math.round(state.zoom * 100), state.currentPage, state.pageCount);
  console.log(state.canPaginate, state.canSearch, state.search);
});

viewer.goToPage(3); // One-based PDF page; clamps to the available range.
viewer.nextPage();
viewer.previousPage();
viewer.search('keyword', { caseSensitive: false }); // Returns ViewerSearchState.
viewer.nextMatch();
viewer.previousMatch();
viewer.clearSearch();
unsubscribe();
```

`ViewerSearchState` contains `query`, `total`, `current` (one-based; `0` for no match), and `caseSensitive`. `onStateChange`, `onPageChange`, and `onSearchChange` are also available as options. React refs and Vue refs expose the same methods; Vue also exposes `ref.api`. React users should unsubscribe in their effect cleanup.

The built-in toolbar hides unsupported actions automatically. Custom toolbars should use `state.canZoom`, `canRotate`, `canFitWidth`, `canReset`, `canPrint`, `canDownload`, and `canFullscreen`, in addition to `canSearch` / `canPaginate`. Disable document operations while `state.loading`. Print/download capabilities respect `printable` / `downloadable`; fullscreen depends on browser support. Enabling a toolbar option cannot force an unsupported action to appear. Unsupported APIs do not change the document state.

| Format | Zoom | Rotate | Fit width | Search / pages |
| --- | --- | --- | --- | --- |
| PDF | Yes | Yes | Yes | Search embedded text when present; page navigation supported. |
| Images | Yes | Yes | Yes | Neither; no OCR. |
| Word `.docx`, Confluence MHTML `.doc`, Markdown, text, code | Yes | Yes | Hidden | Search rendered text; no original page model. |
| Excel | Yes | Hidden | Hidden | Search active sheet; no page model. |
| HTML | Hidden | Hidden | Hidden | Search accessible body text; no page model. |
| Audio/video, legacy `.doc`, unknown formats | Hidden | Hidden | Hidden | Both hidden. |

Fit width is only offered for PDF and images, whose renderers support geometric scaling; other document renderers currently change font sizes. Empty/error views hide content actions, and images must decode successfully before image actions become available. Loaded files can still be downloaded when preview is unsupported. Print is available for printable documents, tables, images and HTML when explicitly enabled.

Confluence `.doc` exports whose payload is `multipart/related` MHTML, plus `.mht` / `.mhtml` files, are rendered as sanitized HTML, including decoded quoted-printable / Base64 content and inline images. MHTML is also detected by its payload when an endpoint only returns a Word MIME type. This uses existing dependencies. Legacy binary `.doc` files remain unsupported and need conversion to `.docx` or PDF.

Search uses pale yellow for matches and orange with a thin outline for the active result. PDF text layers blend highlights with the canvas so even opaque custom highlight colors preserve the visible glyphs. Other document formats retain their text colors and inline layout.

Alternatively, supply `renderToolbar(container, api)` to mount custom DOM **inside** the viewer, including in fullscreen. It is called once per toolbar mount, and can return cleanup. Keep the callback stable in framework components to retain its inputs:

```ts
createViewer('#viewer', {
  file: '/files/report.pdf',
  renderToolbar(container, api) {
    const minus = document.createElement('button');
    minus.textContent = '−';
    minus.onclick = () => api.zoomOut();
    const value = document.createElement('span');
    const plus = document.createElement('button');
    plus.textContent = '+';
    plus.onclick = () => api.zoomIn();
    container.append(minus, value, plus);
    return api.subscribe(state => {
      value.textContent = `${Math.round(state.zoom * 100)}%`;
    });
  }
});
```

Override `.mfv-toolbar`, `.mfv-toolbar-button`, `.mfv-page-input`, `.mfv-zoom-input`, and `.mfv-toolbar-search` for styling. CSS variables include `--mfv-toolbar-height`, `--mfv-toolbar-button-size`, `--mfv-search-highlight`, and `--mfv-search-active-highlight`. Pass variables as strings, for example `style: { '--mfv-toolbar-button-size': '26px' }`.

Custom page inputs must bind their own Enter/blur handlers. `api.goToPage(input.value)` accepts numeric strings as well as numbers, ignores blank/invalid values and clamps to the available page range. Prevent the default Enter action inside forms. Keep the editing value separate from subscribed page state: only overwrite the input when it is not focused. Hide it when `!state.canPaginate` and disable it while loading. Page requests made during PDF rerendering are applied when rendering finishes.

### Preview watermark

Watermarks are disabled by default and need no additional dependency:

```ts
const viewer = createViewer('#viewer', {
  file: '/files/report.pdf',
  watermark: {
    text: ['Internal document', 'User 123'],
    color: '#666666', opacity: 0.15,
    fontSize: 18, fontFamily: 'sans-serif', fontWeight: 500,
    rotate: -25, width: 220, height: 80, gap: [100, 80]
  }
});
viewer.setWatermark(false);
viewer.setWatermark({ text: 'Custom text', color: '#c00' });
viewer.setWatermark(true); // Default: Confidential
```

`watermark` accepts a boolean or `WatermarkOptions`, which also supports `enabled: false`. Text can be a newline-separated string or an array of lines; blank text hides the overlay. Dimensions and gaps use CSS pixels; rotation uses degrees and opacity ranges from 0 to 1. Width/height describe the text area before rotation; increase them for long text. `.mfv-watermark` can be styled to adjust background positioning.

React accepts the `watermark` prop; Vue uses `options.watermark`. Both expose `setWatermark()` on their refs. Each update replaces settings and defaults omitted fields without reloading the document. The overlay covers the visible content area across formats, remains visible during scrolling and zooming, excludes the toolbar, and allows clicks, selection and document search. It affects previews only, without modifying downloads or the library's print output. Native video fullscreen displays the video element separately and does not include the overlay.

| Format | Pages | Search scope |
| --- | --- | --- |
| PDF | Current page, total pages, jump, and scroll tracking | All rendered text layers; `pdf.renderTextLayer` defaults to `true`. Setting it to `false` disables PDF search. |
| Word `.docx`, Markdown, text, code | No original page model | Rendered body text; inline formatting is preserved, code line numbers are excluded. |
| Excel / CSV / TSV | No PDF page model | Rendered cells in the active sheet, bounded by `maxRows` / `maxColumns`. Changing sheets re-applies the query. |
| HTML | No original page model | Accessible iframe body text after loading. Cross-origin iframe DOM cannot be searched. |
| Images, video, audio, legacy `.doc` | No | No text search or OCR. |

Search matches may span inline formatting, but not separate paragraphs, cells or PDF pages. Search results are rebuilt after zoom, rotation and sheet changes. A new file clears the query and page state. Capability flags are available after rendering completes; scanned PDFs with no embedded text have `canSearch: false`. PDF rendering currently processes every page, so very large documents still require further performance work.

## API

| Method | Description |
| --- | --- |
| `setFile(file, options?)` | Replace the current file. |
| `getState()` | Get viewer state. |
| `zoomIn()` / `zoomOut()` | Zoom in or out. |
| `setZoom(zoom)` | Set zoom ratio. |
| `rotate(degrees?)` | Rotate content, default `90`. |
| `reset()` | Reset zoom and rotation. |
| `fitWidth()` | Fit content width to the viewport. |
| `fullscreen(enabled?)` | Enter or exit fullscreen. |
| `download(filename?)` | Download the current file. |
| `print()` | Print current preview. |
| `setSheet(sheetName)` | Switch Excel sheet. |
| `setWatermark(boolean \| WatermarkOptions)` | Replace or disable the preview watermark. |
| `destroy()` | Destroy viewer instance. |

To enable printing:

```ts
createViewer('#viewer', {
  file: '/files/report.pdf',
  printable: true,
  toolbar: {
    print: true
  }
});
```

## Notes

- Legacy `.doc` files are not parsed in-browser. Convert them to `.docx`, PDF, or a server-generated preview.
- Remote URL preview requires server-side CORS support.
- Very large Excel files should use `maxRows`, `maxColumns`, or server-side pagination/chunking.

## Development

```bash
npm install
npm run typecheck
npm run build
```

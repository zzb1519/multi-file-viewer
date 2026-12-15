# multi-file-viewer

## 自定义工具栏、PDF 页码与正文搜索

使用紧凑工具栏，可以实现左侧页码、缩放百分比、适应宽度，右侧正文搜索的布局：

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

缩放百分比支持输入，例如 `125%`；页码输入后按 Enter 或失焦跳转。搜索提供高亮、当前结果/总数、上一处/下一处，支持 Enter 查找下一处、Shift+Enter 查找上一处、Escape 清除，并兼容中文输入法。

### 完全自定义界面

设置 `toolbar: false`，在业务侧自行编写 React/Vue 工具栏，通过 ref、`onReady` 或 `createViewer` 返回的 API 调用功能：

```ts
const unsubscribe = viewer.subscribe(state => {
  // 订阅时立即收到一次快照，之后在状态变化时通知。
  console.log(Math.round(state.zoom * 100));
  console.log(state.currentPage, state.pageCount);
  console.log(state.canPaginate, state.canSearch, state.search);
});

viewer.zoomIn();
viewer.zoomOut();
viewer.setZoom(1.25);
viewer.fitWidth();
viewer.goToPage(3); // PDF 页码从 1 开始，越界自动限制。
viewer.nextPage();
viewer.previousPage();
viewer.search('关键词', { caseSensitive: false });
viewer.nextMatch();
viewer.previousMatch();
viewer.clearSearch();

// 组件卸载时取消订阅。
unsubscribe();
```

`state.search` 包括 `query`、`total`、`current` 和 `caseSensitive`；`current` 从 1 开始，没有结果时为 0。`search()` 同步返回搜索状态，默认不区分大小写，按普通文本匹配，不解释正则表达式。

也可通过选项 `onStateChange`、`onPageChange`、`onSearchChange` 接收变化。React 和 Vue ref 均暴露新增 API，Vue 还可以通过 `ref.api` 访问完整 API。分页、搜索是否可用由 `canPaginate` / `canSearch` 表示，渲染完成后即可获取。

内置工具栏会自动隐藏当前文件不支持的功能。自定义工具栏请使用 `state.canZoom`、`canRotate`、`canFitWidth`、`canReset`、`canPrint`、`canDownload`、`canFullscreen` 判断按钮是否显示，并在 `state.loading` 时禁用文档操作。`canPrint` / `canDownload` 同时受 `printable` / `downloadable` 控制；`canFullscreen` 取决于浏览器支持。开关配置为 `true` 不会强制显示不支持的功能，调用对应 API 也不会改变文件状态。

| 文件类型 | 缩放 | 旋转 | 适应宽度 | 搜索 / 页码 |
| --- | --- | --- | --- | --- |
| PDF | 支持 | 支持 | 支持 | 有内置文字时搜索；支持页码 |
| 图片 | 支持 | 支持 | 支持 | 均不支持，无 OCR |
| Word `.docx`、Markdown、文本、代码 | 支持 | 支持 | 不显示 | 有正文时搜索；无原始页码 |
| Excel | 支持 | 不显示 | 不显示 | 搜索当前工作表；无页码 |
| HTML | 不显示 | 不显示 | 不显示 | 可访问正文时搜索；无页码 |
| 音视频、旧版 `.doc`、未知格式 | 不显示 | 不显示 | 不显示 | 均不显示 |

适应宽度仅在能按几何比例缩放的 PDF 和图片上显示；其他文档当前通过字号缩放，无法可靠改变页面宽度。空白或加载失败时隐藏内容操作；图片解码失败时不显示图片操作。下载仍可用于已加载但无法预览的文件。打印仅用于可打印的文档、表格、图片与 HTML，并须开启 `printable`。

如果希望自定义工具栏位于组件内部、全屏时也可见，使用 `renderToolbar(container, api)`。每次挂载时调用一次，可以返回清理函数；框架中应保持函数引用稳定，避免输入框重新挂载：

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

### 自定义页码输入

自定义页码输入框需要绑定提交事件。`goToPage()` 支持数字或输入框的数字字符串；空值、非数字会忽略，越界页码会限制到有效范围。订阅更新时不要覆盖正在编辑的输入框：

```ts
renderToolbar(container, api) {
  const input = document.createElement('input');
  input.type = 'number';
  input.min = '1';
  input.setAttribute('aria-label', '页码');
  const commit = () => {
    api.goToPage(input.value);
    input.value = String(api.getState().currentPage ?? 1);
  };
  input.onblur = commit;
  input.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      input.blur();
    }
  };
  container.append(input);
  return api.subscribe(state => {
    input.hidden = !state.canPaginate;
    input.disabled = state.loading || !state.canPaginate;
    input.max = String(state.pageCount ?? 1);
    if (document.activeElement !== input) {
      input.value = String(state.currentPage ?? 1);
    }
  });
}
```

React 自定义输入框使用独立的编辑值，在 `onBlur` / `onKeyDown` 中调用 `ref.current?.goToPage(event.currentTarget.value)`；Vue 同样在失焦 / 回车事件中传入输入值。保持 `renderToolbar` 引用稳定。

### 预览水印

默认关闭，适用于所有预览格式，工具栏区域不加水印。无需安装额外依赖：

```ts
const viewer = createViewer('#viewer', {
  file: '/files/report.pdf',
  watermark: {
    text: ['内部资料', '张三 · 仅供查阅'],
    color: '#666666',
    opacity: 0.15,
    fontSize: 18,
    fontFamily: 'sans-serif',
    fontWeight: 500,
    rotate: -25,
    width: 220,
    height: 80,
    gap: [100, 80]
  }
});

viewer.setWatermark(false); // 关闭
viewer.setWatermark({ text: '自定义文案', color: '#c00', opacity: 0.12 });
viewer.setWatermark(true); // 使用默认 Confidential 水印
```

`watermark` 支持 `false`、`true` 或 `WatermarkOptions`；对象内也可通过 `enabled: false` 关闭。文案支持换行字符串或字符串数组，空文案不显示。`fontSize`、`width`、`height`、`gap` 单位为 CSS 像素，`rotate` 单位为度；`width` / `height` 是旋转前的文字区域，长文案可调大。透明度范围为 0–1。可用 `.mfv-watermark` 覆盖背景定位等 CSS。

React 直接传 `watermark` 属性，Vue 通过 `options.watermark` 配置；两者 ref 均暴露 `setWatermark()`。每次调用会替换水印配置，未提供的项恢复默认值；动态更新不重新解析文件。水印覆盖当前可视内容区，滚动和缩放后仍保持，不影响点击、选择文字、搜索。水印仅用于组件预览，不写入下载文件或库内打印输出；原生视频全屏由浏览器单独显示视频元素，也不包含该叠加层。

### 样式与配置

新增工具栏配置：`variant: 'default' | 'compact'`，以及 `filename`、`pageNavigation`、`search` 开关。默认显示文件名、PDF 页码和可搜索格式的搜索框；原有缩放、旋转等开关继续有效。

可通过 CSS 覆盖 `.mfv-toolbar`、`.mfv-toolbar-button`、`.mfv-page-input`、`.mfv-zoom-input`、`.mfv-toolbar-search` 等类，也支持以下变量：

```ts
style: {
  '--mfv-toolbar-height': '34px',
  '--mfv-toolbar-button-size': '26px',
  '--mfv-search-highlight': '#fff0a0',
  '--mfv-search-active-highlight': '#ffbd66'
}
```

### 支持范围

| 格式 | 分页 | 搜索 |
| --- | --- | --- |
| PDF | 当前页、总页数、跳页、滚动同步 | 搜索全部已渲染页面的内置文字；`pdf.renderTextLayer` 默认改为 `true`，设为 `false` 会关闭 PDF 搜索。 |
| Word `.docx`、Confluence MHTML `.doc`、Markdown、TXT、代码 | 无原始分页 | 搜索正文，保留行内格式；代码行号不参与搜索。 |
| Excel、CSV、TSV | 无 PDF 分页 | 当前工作表中已渲染的单元格，受 `maxRows` / `maxColumns` 限制；切换工作表保留关键词并重新匹配。 |
| HTML | 无原始分页 | 加载后可访问的 iframe 正文；跨域 iframe 的 DOM 无法搜索。 |
| 图片、音视频、旧版 `.doc` | 无 | 不提供文字搜索、OCR。 |

Confluence 导出时带有 `multipart/related` MIME 内容的 `.doc` 文件，以及 `.mht` / `.mhtml` 文件会识别为 MHTML 网页归档，解码 quoted-printable / Base64 正文和内嵌图片，并经过 DOMPurify 清理。即使接口仅提供 Word MIME 类型而未带文件扩展名，也会按实际 MHTML 内容识别。其他传统二进制 `.doc` 仍不支持，需转换为 `.docx` 或 PDF。该格式使用现有依赖，无需额外安装解析包。

搜索可以跨行内标签匹配，不跨独立段落、单元格或 PDF 页面。缩放、旋转、切换工作表后恢复关键词并重建高亮；更换文件时清空搜索和页码。没有内置文字的扫描 PDF 会返回 `canSearch: false`。PDF 目前仍逐页渲染全部页面，大文件性能需要单独优化。

搜索默认使用淡黄色背景；当前结果使用橙色背景及细描边。PDF 高亮在页面内使用混合显示，保留 Canvas 原始字形，即使通过 CSS 变量设置不透明颜色也不会盖住文字；HTML 和其他文档保持原文字颜色及行内排版。

运行 `node scripts/test-browser.mjs` 可执行本机 Chromium/Edge 浏览器回归验证；可通过 `VIEWER_BROWSER` 指定浏览器路径。

[English](./README.md) | [GitHub](https://github.com/zzb1519/multi-file-viewer)


## 特性

- 支持 React、Vue 3、原生 JS 调用。
- 框架安全的子路径入口：React 项目不需要安装/解析 Vue，Vue 项目不需要安装/解析 React。
- 内置 PDF、Excel/CSV/TSV、Word `.docx`、Markdown、代码、纯文本、HTML、图片、音视频预览。
- 工具栏使用 Lucide 图标：放大、缩小、适应宽度、旋转、重置、下载、全屏/退出全屏。宽度不足时会保留稳定标题区域，并把剩余按钮收纳到更多菜单。
- 支持国际化，默认中文；可通过 `locale: 'en-US'` 切换英文，也可传对象覆盖按钮 tooltip。
- 支持布局策略：默认按文件自然尺寸显示，也可选择适应宽度或完整包含在容器内。
- Excel 支持底部工作表切换、内容自适应列宽、自动换行、手动拖拽列宽/行高、隐藏式内部滚动、最大行列限制。
- 支持远程链接加载配置：headers、CORS mode、credentials、cache、referrerPolicy。
- 加载或渲染失败时会展示具体错误内容。

## 安装

```bash
npm install multi-file-viewer
```

```bash
yarn add multi-file-viewer
```

## 引用路径

| 场景 | 引用路径 | 说明 |
| --- | --- | --- |
| React | `multi-file-viewer/react` | 不会导入 Vue。 |
| Vue 3 | `multi-file-viewer/vue` | 不会导入 React。 |
| 原生 JS / 核心 API | `multi-file-viewer` | 只导出核心 viewer、renderers 和类型。 |
| 样式 | `multi-file-viewer/style.css` | 在应用中导入一次。 |

不要从根入口导入 `MultiFileViewerReact` 或 `MultiFileViewerVue`。根入口现在刻意保持框架无关，避免 React 项目因为误用根入口而解析 Vue。

## TypeScript 模块解析

`multi-file-viewer` 会为 `multi-file-viewer/react` 和 `multi-file-viewer/vue` 发布子路径类型声明。`0.1.3` 起也补充了 `typesVersions` 兜底，兼容仍在使用旧版 `node` 模块解析的项目。

对于 Vite、React、Vue 等现代打包项目，仍然推荐在引用项目的 `tsconfig.json` 中使用：

```json
{
  "compilerOptions": {
    "moduleResolution": "bundler",
    "module": "ESNext"
  }
}
```

如果项目使用 Node 风格 ESM 解析，可以使用：

```json
{
  "compilerOptions": {
    "moduleResolution": "node16",
    "module": "Node16"
  }
}
```

## React 使用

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
      excel={{
        autoFit: true,
        wrapText: true,
        allowManualResize: true
      }}
    />
  );
}
```

## Vue 3 使用

```vue
<template>
  <MultiFileViewerVue :options="options" />
</template>

<script setup lang="ts">
import { MultiFileViewerVue, type MultiFileViewerOptions } from 'multi-file-viewer/vue';
import 'multi-file-viewer/style.css';

const options: MultiFileViewerOptions = {
  file: { source: '/files/spec.docx', name: 'spec.docx' },
  height: 680
};
</script>
```

## 原生 JS 使用

```ts
import { createViewer } from 'multi-file-viewer';
import 'multi-file-viewer/style.css';

const viewer = createViewer('#viewer', {
  file: '/files/readme.md',
  height: 640
});
```

## 国际化

默认中文：

```ts
createViewer('#viewer', {
  file: '/files/report.pdf'
});
```

英文：

```ts
createViewer('#viewer', {
  file: '/files/report.pdf',
  locale: 'en-US'
});
```

自定义部分 tooltip：

```ts
createViewer('#viewer', {
  file: '/files/report.pdf',
  locale: {
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit fullscreen'
  }
});
```

也可以使用 `language: 'zh-CN' | 'en-US' | 'en'`。如果 `locale` 是字符串，它会作为语言选择；如果 `locale` 是对象，它会覆盖当前语言里的部分文案。

## 远程链接与跨域

如果 `file` 是远程 URL，本库会使用 `fetch` 拉取文件。跨域能否成功最终取决于文件服务器是否返回正确的 CORS 响应头，例如 `Access-Control-Allow-Origin`。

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

## 支持格式

| 类型 | 扩展名 |
| --- | --- |
| PDF | `.pdf` |
| Word | `.docx`，`.doc` 会显示转换提示 |
| Excel | `.xlsx` `.xls` `.xlsm` `.csv` `.tsv` |
| Markdown | `.md` `.markdown` `.mdx` |
| 代码 | `.js` `.jsx` `.ts` `.tsx` `.json` `.css` `.py` `.go` `.rs` `.java` `.sql` 等 |
| 文本 | `.txt` `.log` |
| HTML | `.html` `.htm` |
| 图片 | `.jpg` `.png` `.gif` `.webp` `.svg` `.bmp` `.tiff` 等 |
| 音视频 | `.mp4` `.webm` `.mov` `.mp3` `.wav` 等 |

## 布局策略

`width` 和 `height` 控制 viewer 外层容器尺寸。文件内容默认按自身自然尺寸显示，内容过大时滚动，内容较小时保持居中或阅读宽度。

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

需要让内容适配容器时，可以使用 `layout.fit`：

| 值 | 说明 |
| --- | --- |
| `'natural'` | 默认值，保留文件/内容自然尺寸，必要时滚动。 |
| `'width'` | Word、Markdown、代码、PDF 等尽量适应可用宽度。 |
| `'contain'` | 图片、视频、HTML、PDF 等尽量完整包含在可用宽高内。 |

## 配置总览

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

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `fit` | `'natural' \| 'width' \| 'contain'` | `'natural'` | 内容尺寸策略。 |
| `documentMaxWidth` | `string \| number` | `960` | natural 模式下 Word、Markdown、文本和代码的最大阅读宽度。 |
| `contentPadding` | `string \| number` | `16` | 文件显示区内边距。 |

### ToolbarConfig

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `visible` | `boolean` | `true` | 是否显示工具栏。 |
| `variant` | `'default' \| 'compact'` | `'default'` | 紧凑布局将操作区放左侧、搜索放右侧。 |
| `filename` | `boolean` | `true` | 是否显示文件名。 |
| `pageNavigation` | `boolean` | `true` | 是否显示 PDF 页码输入和总页数。 |
| `search` | `boolean` | `true` | 有可搜索文字时显示正文搜索。 |
| `zoom` | `boolean` | `true` | 是否显示放大/缩小与缩放百分比。 |
| `rotate` | `boolean` | `true` | 是否显示旋转按钮。 |
| `download` | `boolean` | `true` | 是否显示下载按钮。 |
| `print` | `boolean` | `false` | 是否显示打印按钮。 |
| `fullscreen` | `boolean` | `true` | 是否显示全屏/退出全屏按钮。 |
| `fitWidth` | `boolean` | `true` | 是否显示适应宽度按钮。 |
| `reset` | `boolean` | `true` | 是否显示重置按钮。 |

### ViewerLocale

| 参数 | 默认中文 | 说明 |
| --- | --- | --- |
| `loading` | `正在加载预览...` | 加载提示。 |
| `unsupported` | `暂不支持预览该文件类型。` | 不支持格式提示。 |
| `zoomIn` | `放大` | 放大按钮 tooltip。 |
| `zoomOut` | `缩小` | 缩小按钮 tooltip。 |
| `rotate` | `旋转` | 旋转按钮 tooltip。 |
| `download` | `下载` | 下载按钮 tooltip。 |
| `print` | `打印` | 打印按钮 tooltip。 |
| `fullscreen` | `全屏` | 进入全屏 tooltip。 |
| `exitFullscreen` | `退出全屏` | 退出全屏 tooltip。 |
| `fitWidth` | `适应宽度` | 适应宽度按钮 tooltip。 |
| `reset` | `重置` | 重置按钮 tooltip。 |
| `more` | `更多操作` | 工具栏更多菜单 tooltip。 |
| `sheet` | `工作表` | Excel sheet 标签 title 前缀。 |
| `page` | `页` | 页码文案。 |
| `error` | `预览失败` | 错误标题。 |

### ExcelOptions

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `sheetName` | `string` | 第一个 sheet | 初始显示的工作表名称。 |
| `maxRows` | `number` | `10000` | 最大渲染行数。 |
| `maxColumns` | `number` | `200` | 最大渲染列数。 |
| `autoFit` | `boolean` | `true` | 是否根据内容估算列宽。 |
| `wrapText` | `boolean` | `true` | 是否自动换行。 |
| `minColumnWidth` | `number` | `72` | 最小列宽。 |
| `maxColumnWidth` | `number` | `360` | 自动列宽最大值。 |
| `rowHeight` | `number \| 'auto'` | `'auto'` | 行高。 |
| `allowManualResize` | `boolean` | `true` | 是否允许拖拽调整列宽和行高。 |

## API

| 方法 | 说明 |
| --- | --- |
| `setFile(file, options?)` | 切换文件。 |
| `getState()` | 获取当前状态。 |
| `zoomIn()` / `zoomOut()` | 放大或缩小。 |
| `setZoom(zoom)` | 设置缩放比例。 |
| `rotate(degrees?)` | 旋转，默认 90 度。 |
| `reset()` | 重置缩放和旋转。 |
| `fitWidth()` | 适应容器宽度。 |
| `fullscreen(enabled?)` | 进入或退出全屏。 |
| `download(filename?)` | 下载当前文件。 |
| `print()` | 打印当前预览。 |
| `setSheet(sheetName)` | 切换 Excel 工作表。 |
| `setWatermark(boolean \| WatermarkOptions)` | 替换预览水印配置或关闭水印。 |
| `destroy()` | 销毁实例。 |

如需开启打印：

```ts
createViewer('#viewer', {
  file: '/files/report.pdf',
  printable: true,
  toolbar: {
    print: true
  }
});
```

## 本地开发

```bash
npm install
npm run typecheck
npm run build
```

# Changelog

All notable changes to this project will be documented in this file.

## 0.3.0 - 2026-12-15

- Add optional preview watermarks with custom multiline text, font, color, opacity, rotation and tile spacing; expose dynamic configuration through core, React and Vue without reloading files or adding dependencies.
- Accept numeric strings in PDF `goToPage`, ignore blank/invalid input and explicitly commit built-in page inputs on Enter/blur.
- Preserve page requests during PDF rerendering and prevent restored page positions from overriding navigation in ready-state subscribers.
- Document custom page inputs and preview-only watermark scope; add browser regressions for actual page positioning, overlays and framework APIs.

## 0.2.2 - 2026-12-14

- Added browser-side parsing for Confluence MHTML exports returned with `.doc`, `.mht`, `.mhtml` filenames or Word MIME types.
- Decode quoted-printable/Base64 HTML and inline CID/content-location images; sanitize the rendered body and enable text search.
- Keep actual legacy binary `.doc` files unsupported and avoid adding runtime dependencies.
- Added browser coverage for MHTML exports, encoded Chinese text, embedded images, sanitization, searching and binary DOC fallback.

## 0.2.1 - 2026-12-08

- Fixed opaque PDF search highlights covering canvas text; added pale yellow matches and an outlined orange active result.
- Hide unsupported toolbar actions by the actual rendered file; expose action capability flags for custom toolbars and ignore unsupported API calls.
- Wait for images to decode before exposing image actions; hide content actions for failed previews and keep unsupported controls out of overflow menus.
- Fixed document printing to use a local frame instead of a noopener window that cannot be accessed.
- Added browser capability coverage and a pixel regression test proving opaque highlights preserve PDF text.

## 0.2.0

- Added compact toolbars, editable zoom percentages, PDF page inputs and document search controls.
- Added custom toolbar mounting/cleanup, state subscriptions, PDF page navigation and search APIs across core, React and Vue.
- Added PDF.js text layers, search highlighting and result navigation for PDF, Word, Markdown, code, text, active Excel sheets and accessible HTML frames. No OCR is performed.
- Preserve search after zoom/rotation/sheet changes; cancel superseded PDF renders and prevent stale file updates.
- Avoid document rerenders for callback-only or toolbar-only framework updates.
- Added browser regression tests and custom toolbar examples in English and Chinese documentation.

## 0.1.5 - 2026-05-19

### Fixed

- Stabilized the toolbar title area so narrow toolbars no longer push or cover the file name.
- Added native title tooltip support for long file names in the toolbar.
- Adjusted Excel preview sizing so internal scrollbars no longer consume table width or height.
- Let Excel use the outer viewport for natural-size overflow while keeping hidden internal scrollbars for sticky headers.

## 0.1.4 - 2026-05-19

### Added

- Added `layout.fit` with `natural`, `width`, and `contain` strategies.
- Added `layout.documentMaxWidth` and `layout.contentPadding` for document width and preview padding control.
- Added responsive toolbar overflow handling. Extra toolbar actions collapse into a more menu when the toolbar is too narrow.

### Fixed

- Fixed `.ts`, `.tsx`, `.mts`, `.cts`, `.mjs`, and `.cjs` file detection so code files are not misclassified by server MIME types such as media content types.

## 0.1.3 - 2026-05-15

### Changed

- Added `typesVersions` fallbacks for `multi-file-viewer/react`, `multi-file-viewer/vue`, and `multi-file-viewer/style.css`.
- Improved compatibility for projects still using older TypeScript `moduleResolution` settings.
- Documented recommended TypeScript module resolution settings in English and Chinese READMEs.

## 0.1.2 - 2026-05-15

### Changed

- Disabled the print toolbar button by default.
- Set `printable` default to `false`; enable printing explicitly with `printable: true` and `toolbar.print: true`.
- Updated README and README.zh-CN with print enablement examples.
- Made the root entry framework-neutral. React components must be imported from `multi-file-viewer/react`, Vue components from `multi-file-viewer/vue`, and vanilla/core APIs from `multi-file-viewer`.
- Added package metadata for the GitHub repository: `https://github.com/zzb1519/multi-file-viewer`.
- Reworked documentation with an English default README and a separate Chinese README.
- Added npm and yarn installation examples.

### Added

- Added internationalization support through `language` and `locale`.
- Added built-in locale presets for `zh-CN`, `en-US`, and `en`.
- Added documentation for framework-specific import paths to avoid React projects resolving Vue and Vue projects resolving React.

## 0.1.0 - 2026-05-08

### Added

- Initial npm library structure with ESM, CJS, CSS, and TypeScript declaration outputs.
- Framework adapters for React, Vue 3, and vanilla JavaScript.
- Native renderers for PDF, Excel/CSV/TSV, Word `.docx`, Markdown, code, text, HTML, images, video, and audio.
- Chinese icon toolbar powered by Lucide icons, including zoom, fit width, rotate, reset, print, download, fullscreen, and exit fullscreen.
- Runtime API for setting files, zooming, rotating, fitting width, fullscreen, downloading, printing, sheet switching, and destroying the viewer.
- Excel-like preview with bottom sheet tabs, sticky row/column headers, autofit columns, wrapped text, manual column width resizing, manual row height resizing, and partial cell style mapping.
- Code highlighting with Prism and stable left-aligned line numbers for JSX/TSX and other code files.
- DOMPurify sanitization for Markdown and Word-generated HTML.
- Remote file loading options for headers, CORS mode, credentials, cache, referrer policy, and cross-origin behavior.
- Inline error display with detailed message/stack output when file loading or rendering fails.
- Detailed README documentation covering all compound option types and API methods.

### Notes

- Legacy `.doc` files are not parsed in-browser; convert to `.docx`, PDF, or a server-generated preview format.
- Remote URL preview still requires the file server to allow CORS.

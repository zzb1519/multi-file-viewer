import type { LoadedFile, ViewerState } from '../types';

export type ContentCapabilities = Pick<ViewerState, 'canZoom' | 'canRotate' | 'canFitWidth' | 'canReset' | 'canPrint'>;

/** Match the rendered surface, rather than advertising controls based on a filename alone. */
export function contentCapabilities(container: HTMLElement, file?: LoadedFile): ContentCapabilities {
  const pdf = Boolean(container.querySelector('.mfv-pdf-canvas'));
  const document = Boolean(container.querySelector('.mfv-word, .mfv-markdown, .mfv-text, .mfv-code'));
  const excel = Boolean(container.querySelector('.mfv-excel-table'));
  const image = container.querySelector<HTMLImageElement>('.mfv-image');
  const loadedImage = Boolean(image?.complete && image.naturalWidth);
  const html = Boolean(container.querySelector('.mfv-html'));
  const canZoom = Boolean(file && (pdf || document || excel || loadedImage));
  const canRotate = Boolean(file && (pdf || document || loadedImage));
  return {
    canZoom,
    canRotate,
    // Text renderers resize fonts, not document widths. Only PDF and images currently
    // implement geometric scaling that can actually fit the content to the viewport.
    canFitWidth: Boolean(file && (pdf || loadedImage)),
    canReset: canZoom || canRotate,
    canPrint: Boolean(file && (pdf || document || excel || loadedImage || html))
  };
}

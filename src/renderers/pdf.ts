import { createElement } from '../utils/dom';
import type { RendererContext, ViewerRenderer } from '../types';

export const pdfRenderer: ViewerRenderer = {
  kind: 'pdf',
  async render(container, context) {
    const pdfjs = await import('pdfjs-dist');
    if (context.signal?.aborted) return;
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
    }

    const documentTask = pdfjs.getDocument({ data: context.file.arrayBuffer?.slice(0) });
    let renderTask: ReturnType<import('pdfjs-dist').PDFPageProxy['render']> | undefined;
    let textLayer: InstanceType<typeof pdfjs.TextLayer> | undefined;
    let completed = false;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      renderTask?.cancel();
      textLayer?.cancel();
      void documentTask.destroy().catch(() => {});
    };
    context.signal?.addEventListener('abort', cleanup, { once: true });
    try {
      const pdf = await documentTask.promise;
      if (context.signal?.aborted) return;
      context.setState({ pageCount: pdf.numPages });

      const wrapper = createElement('div', { className: 'mfv-pdf' });
      wrapper.style.gap = `${context.options.pdf.pageGap}px`;
      container.appendChild(wrapper);
      const basePage = await pdf.getPage(1);
      if (context.signal?.aborted) return;
      const baseViewport = basePage.getViewport({
        scale: 1,
        rotation: context.state.rotate
      });
      const layoutScale = resolveLayoutScale(container, context, baseViewport.width, baseViewport.height);

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = pageNumber === 1 ? basePage : await pdf.getPage(pageNumber);
        if (context.signal?.aborted) return;
        const viewport = page.getViewport({
          scale: context.state.zoom * layoutScale,
          rotation: context.state.rotate
        });
        const pageFrame = createElement('div', {
          className: 'mfv-pdf-page',
          attrs: { 'data-page': String(pageNumber) }
        });
        const canvas = createElement('canvas', { className: 'mfv-pdf-canvas' });
        const outputScale = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        const context2d = canvas.getContext('2d');
        if (!context2d) throw new Error('Canvas 2D context is not available.');

        pageFrame.appendChild(canvas);
        wrapper.appendChild(pageFrame);
        renderTask = page.render({
          canvasContext: context2d,
          viewport,
          transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined
        });
        await renderTask.promise;
        renderTask = undefined;
        if (context.signal?.aborted) return;
        if (context.options.pdf.renderTextLayer) {
          const layer = createElement('div', { className: 'mfv-pdf-text-layer' });
          // PDF.js calculates glyph positions and horizontal scaling from this viewport.
          layer.style.setProperty('--scale-factor', String(viewport.scale));
          pageFrame.append(layer);
          textLayer = new pdfjs.TextLayer({
            textContentSource: page.streamTextContent(),
            container: layer,
            viewport
          });
          await textLayer.render();
          textLayer = undefined;
        }
        page.cleanup();
      }
      completed = true;
    } finally {
      // Keep embedded fonts alive for the text layer until the viewer retires this render.
      if (!completed || !context.signal) {
        context.signal?.removeEventListener('abort', cleanup);
        cleanup();
      }
    }
  }
};

function resolveLayoutScale(container: HTMLElement, context: RendererContext, width: number, height: number): number {
  const fit = context.options.layout.fit;
  if (fit === 'natural') {
    return 1;
  }

  const content = container.closest<HTMLElement>('.mfv-content');
  const view = container.closest<HTMLElement>('.mfv-viewport');
  const style = content ? getComputedStyle(content) : undefined;
  const paddingX = style ? parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) : 0;
  const paddingY = style ? parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) : 0;
  const availableWidth = Math.max(1, (view?.clientWidth ?? container.clientWidth) - paddingX - 2);
  const widthScale = availableWidth / width;
  if (fit === 'width') {
    return widthScale;
  }

  const availableHeight = Math.max(1, (view?.clientHeight ?? container.clientHeight) - paddingY - 2);
  return Math.min(widthScale, availableHeight / height);
}

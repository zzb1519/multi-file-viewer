import type { WatermarkOptions } from '../types';
import { createElement } from '../utils/dom';

/** A viewport overlay keeps watermarks visible while scrolling, without indexing text or intercepting input. */
export class Watermark {
  readonly element = createElement('div', { className: 'mfv-watermark', attrs: { 'aria-hidden': 'true' } });
  private key = '';

  update(value: boolean | WatermarkOptions): void {
    const options = typeof value === 'object' ? value : {};
    const key = JSON.stringify(value);
    if (key === this.key) return;
    this.key = key;
    const lines = Array.isArray(options.text) ? options.text : (options.text ?? 'Confidential').split('\n');
    this.element.hidden = value === false || options.enabled === false || !lines.some(line => line.trim());
    this.element.style.backgroundImage = '';
    if (this.element.hidden) return;

    const width = positive(options.width, 200);
    const height = positive(options.height, 80);
    const fontSize = positive(options.fontSize, 16);
    const rotate = finite(options.rotate, -22) % 360;
    const radians = rotate * Math.PI / 180;
    const tileWidth = Math.ceil(Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians)) + Math.max(0, finite(options.gap?.[0], 100)));
    const tileHeight = Math.ceil(Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians)) + Math.max(0, finite(options.gap?.[1], 80)));
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.setAttribute('width', String(tileWidth));
    svg.setAttribute('height', String(tileHeight));
    svg.setAttribute('viewBox', `0 0 ${tileWidth} ${tileHeight}`);
    const group = document.createElementNS(namespace, 'g');
    group.setAttribute('transform', `translate(${tileWidth / 2} ${tileHeight / 2}) rotate(${rotate})`);
    group.setAttribute('opacity', String(Math.max(0, Math.min(1, finite(options.opacity, 0.12)))));
    lines.forEach((line, index) => {
      const text = document.createElementNS(namespace, 'text');
      text.setAttribute('x', '0');
      text.setAttribute('y', String((index - (lines.length - 1) / 2) * fontSize * 1.4));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'central');
      text.setAttribute('fill', options.color ?? '#000000');
      text.setAttribute('font-size', String(fontSize));
      text.setAttribute('font-family', options.fontFamily ?? 'sans-serif');
      text.setAttribute('font-weight', String(options.fontWeight ?? 400));
      text.textContent = line;
      group.append(text);
    });
    svg.append(group);
    const source = new XMLSerializer().serializeToString(svg);
    this.element.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(source)}")`;
    this.element.style.backgroundSize = `${tileWidth}px ${tileHeight}px`;
  }
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function positive(value: number | undefined, fallback: number): number {
  return Math.max(1, finite(value, fallback));
}

import type { SearchOptions } from '../types';

export interface SearchMatch {
  elements: HTMLElement[];
  page?: number;
}

interface TextRun {
  node: Text;
  start: number;
  end: number;
}

/** Clear only our own markup, leaving links, syntax highlighting and cell styles intact. */
export function clearHighlights(container: HTMLElement): void {
  const parents = new Set<Node>();
  container.querySelectorAll('mark.mfv-search-highlight').forEach(mark => {
    const parent = mark.parentNode;
    if (parent) {
      parents.add(parent);
      mark.replaceWith(...Array.from(mark.childNodes));
    }
  });
  parents.forEach(parent => parent.normalize());
}

/** Search inline runs together, but never combine separate paragraphs, cells or PDF pages. */
export function highlightText(roots: HTMLElement[], query: string, options: SearchOptions = {}): SearchMatch[] {
  if (!query) return [];
  const matches: SearchMatch[] = [];
  // Escape every regexp metacharacter: search is always literal. RegExp indices refer to
  // the original UTF-16 text even for case-insensitive Unicode matches.
  const expression = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options.caseSensitive ? 'gu' : 'giu');

  for (const root of roots) {
    const groups: { text: string; runs: TextRun[] }[] = [];
    let group = { text: '', runs: [] as TextRun[] };
    const flush = () => {
      if (group.runs.length) groups.push(group);
      group = { text: '', runs: [] };
    };
    const walk = (element: Node) => {
      if (element.nodeType === Node.TEXT_NODE) {
        const node = element as Text;
        const start = group.text.length;
        group.text += node.data;
        group.runs.push({ node, start, end: group.text.length });
        return;
      }
      if (element.nodeType !== Node.ELEMENT_NODE) return;
      const html = element as HTMLElement;
      if (html.matches('script,style,noscript,[hidden],.mfv-code-no,.mfv-row-resize,.mfv-column-resize')) return;
      const boundary = html.matches('p,div,section,article,h1,h2,h3,h4,h5,h6,li,td,th,pre,blockquote,.mfv-code-line');
      if (boundary) flush();
      if (html.tagName === 'BR') {
        // A PDF line break has no text node. Preserve it in the index.
        group.text += '\n';
      } else {
        Array.from(element.childNodes).forEach(walk);
      }
      if (boundary) flush();
    };
    walk(root);
    flush();

    for (const { text, runs } of groups) {
      expression.lastIndex = 0;
      const ranges: { start: number; end: number; match: SearchMatch }[] = [];
      for (const result of text.matchAll(expression)) {
        const match: SearchMatch = {
          elements: [],
          page: Number(root.closest<HTMLElement>('[data-page]')?.dataset.page) || undefined
        };
        matches.push(match);
        ranges.push({ start: result.index!, end: result.index! + result[0].length, match });
      }
      // Split each original text node once; a logical match can span multiple inline nodes.
      let firstRange = 0;
      for (const run of runs) {
        while (firstRange < ranges.length && ranges[firstRange].end <= run.start) firstRange += 1;
        if (firstRange === ranges.length || ranges[firstRange].start >= run.end) continue;
        const fragment = document.createDocumentFragment();
        let offset = 0;
        for (let index = firstRange; index < ranges.length && ranges[index].start < run.end; index += 1) {
          const range = ranges[index];
          const start = Math.max(0, range.start - run.start);
          const end = Math.min(run.node.length, range.end - run.start);
          if (start >= end) continue;
          fragment.append(document.createTextNode(run.node.data.slice(offset, start)));
          const mark = document.createElement('mark');
          mark.className = 'mfv-search-highlight';
          mark.textContent = run.node.data.slice(start, end);
          fragment.append(mark);
          range.match.elements.push(mark);
          offset = end;
        }
        fragment.append(document.createTextNode(run.node.data.slice(offset)));
        run.node.replaceWith(fragment);
      }
    }
  }
  return matches.filter(match => match.elements.length > 0);
}

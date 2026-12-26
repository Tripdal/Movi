import { expect, type Page } from '@playwright/test';

/** Collects everything that must never happen: console errors, crashes and requests to other sites. */
export function watch(page: Page): () => void {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`crash: ${e.message}`));
  page.context().on('request', (r) => {
    const url = new URL(r.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== new URL(page.url()).origin && page.url() !== 'about:blank') {
      problems.push(`request to another site: ${r.url()}`);
    }
  });
  return () => expect(problems).toEqual([]);
}

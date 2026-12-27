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

/**
 * Draws only every 15th picture. Test machines have no graphics card, and drawing everything in software leaves too little
 * time for the game itself. The game code, all shaders and the console checks run as usual.
 */
export const drawLess = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    let picture = 0;
    const count = () => {
      picture++;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    type Draw = (...args: unknown[]) => void;
    const thin = (owner: object, name: string) => {
      const draw = (owner as Record<string, Draw | undefined>)[name];
      if (!draw) return;
      const value: Draw = function (this: unknown, ...args) {
        if (picture % 15 === 0) draw.apply(this, args);
      };
      Object.defineProperty(owner, name, { value });
    };
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'blitFramebuffer']) thin(gl, name);
    const find = gl.getExtension as (name: string) => object | null;
    const known = new WeakSet<object>();
    Object.defineProperty(gl, 'getExtension', {
      value(this: WebGL2RenderingContext, name: string) {
        const found = find.call(this, name);
        if (found && name === 'WEBGL_multi_draw' && !known.has(found)) {
          known.add(found);
          for (const each of ['multiDrawElementsWEBGL', 'multiDrawArraysWEBGL', 'multiDrawElementsInstancedWEBGL']) thin(found, each);
        }
        return found;
      },
    });
  });

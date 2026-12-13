// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const render = vi.hoisted(() => vi.fn());
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render }) }));

beforeEach(() => { vi.resetModules(); render.mockClear(); document.body.innerHTML = '<div id="root"></div>'; });

describe('rutas antiguas del asistente', () => {
  it.each(['/assistant', '/assistant/conversation'])('%s lleva a la búsqueda', async path => {
    window.history.replaceState(null, '', path);
    await import('../../src/main.jsx');
    expect(window.location.pathname).toBe('/search');
    expect(render.mock.calls[0][0].props.path).toBe('/search');
  });
});

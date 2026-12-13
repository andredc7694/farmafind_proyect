import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = name => readFileSync(fileURLToPath(new URL(`../../src/design/${name}`, import.meta.url)), 'utf8');
const fase6a = source => source.slice(source.indexOf('Spec 037 · Fase 6a'));
const screens = fase6a(css('screens.css'));
const chat = fase6a(css('farmaia.css'));

describe('Spec 037 · Fase 6a: reglas de estilo del área Público', () => {
  it('el mapa no se superpone a la barra ni a FarmaIA y su popup se lee', () => {
    expect(screens).toContain('.pharmacy-map { isolation: isolate; }');
    expect(screens).toContain('.leaflet-popup-content a.button-link { color: var(--on-primary); }');
  });
  it('las opciones de la búsqueda no heredan el degradado primario al pasar el cursor', () => {
    for (const selector of ['.offer-option-item button:hover', '.home-popular button:hover', '.where-option:hover']) {
      expect(screens).toContain(selector);
    }
  });
  it('el tema del dispositivo en oscuro tiene sus propias reglas', () => {
    expect(screens).toContain('@media (prefers-color-scheme: dark)');
    expect(screens).toContain(":root:not([data-theme='light']):not([data-theme='dark']) .home-quick-icon");
  });
  it('en celular y tableta el botón tiene su propia franja y el contenido deja ese margen', () => {
    expect(chat).toContain('@media (max-width: 1023px)');
    expect(chat).toContain('.chat-bubble:has(> .chat-toggle)');
    expect(chat).toContain('padding-bottom: calc(57px + env(safe-area-inset-bottom))');
    expect(chat).toContain('scroll-padding-bottom: 64px');
  });
  it('Mi perfil usa una columna de formulario con FarmaIA abierta entre 1024 y 1279 px', () => {
    expect(chat).toContain("body[data-chat='open'] .profile-content form.profile-form");
  });
  it('la burbuja reserva su espacio entre 1024 y 1279 px y en móvil es solo un icono', () => {
    expect(chat).toContain('@media (max-width: 1279px)');
    expect(chat).toContain('.chat-toggle-label { display: none; }');
    expect(chat).toContain('@media (min-width: 1024px) and (max-width: 1279px)');
    expect(chat).toContain('margin-right: 392px');
  });
});

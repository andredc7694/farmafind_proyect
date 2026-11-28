// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { THEME_VALUES, applyTheme, chooseTheme, initTheme, readStoredTheme, storeTheme, syncThemeFromProfile } from '../../src/app/theme.js';
import { ThemeSwitcher } from '../../src/app/ThemeSwitcher.jsx';
import { AccountMenu } from '../../src/app/AccountMenu.jsx';

beforeEach(() => { document.documentElement.removeAttribute('data-theme'); window.localStorage.clear(); });
afterEach(cleanup);

describe('F08.1 tema claro / oscuro / sistema', () => {
  it('aplica el tema al instante y entiende solo los tres valores', () => {
    expect(applyTheme('OSCURO')).toBe('OSCURO'); expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(applyTheme('CLARO')).toBe('CLARO'); expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(applyTheme('violeta')).toBe('SISTEMA'); expect(document.documentElement.getAttribute('data-theme')).toBe('system');
    expect(THEME_VALUES).toEqual(['SISTEMA', 'CLARO', 'OSCURO']);
  });

  it('un visitante lo recuerda solo en el navegador, con un único valor y sin datos personales', async () => {
    await chooseTheme('OSCURO', { signedIn: false });
    expect(window.localStorage.getItem('ff-theme')).toBe('OSCURO');
    expect(Object.keys(window.localStorage)).toEqual(['ff-theme']);
    expect(initTheme()).toBe('OSCURO'); expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(storeTheme('morado')).toBe(false); expect(readStoredTheme()).toBe('OSCURO');
  });

  it('sin almacenamiento disponible usa el tema del sistema y no falla', async () => {
    const broken = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
    expect(readStoredTheme(broken)).toBe('SISTEMA');
    expect(storeTheme('CLARO', broken)).toBe(false);
    expect(await chooseTheme('CLARO', { storage: broken })).toBe('CLARO');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('con sesión lo guarda en el perfil enviando solo el tema; si el perfil falla, el cambio local se conserva', async () => {
    const profile = { update: vi.fn().mockResolvedValue({}) };
    await chooseTheme('OSCURO', { signedIn: true, profile });
    expect(profile.update).toHaveBeenCalledWith({ theme: 'OSCURO' });
    const failing = { update: vi.fn().mockRejectedValue(new Error('500')) };
    expect(await chooseTheme('CLARO', { signedIn: true, profile: failing })).toBe('CLARO');
    expect(window.localStorage.getItem('ff-theme')).toBe('CLARO');
  });

  it('al iniciar sesión el perfil gana y se refleja en el navegador', () => {
    storeTheme('CLARO');
    expect(syncThemeFromProfile('OSCURO')).toBe('OSCURO');
    expect(window.localStorage.getItem('ff-theme')).toBe('OSCURO'); expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(syncThemeFromProfile('basura')).toBe('OSCURO');
  });

  it('F08.2: el ícono abre una lista con las tres opciones; con sesión toma el valor del perfil y guarda el elegido', async () => {
    const profile = { get: vi.fn().mockResolvedValue({ theme: 'OSCURO' }), update: vi.fn().mockResolvedValue({}) };
    render(<ThemeSwitcher signedIn profile={profile} />);
    const toggle = screen.getByRole('button', { name: /^Tema:/ });
    await waitFor(() => expect(toggle.getAttribute('aria-label')).toBe('Tema: Oscuro. Cambiar tema'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    const options = screen.getAllByRole('menuitemradio');
    expect(options.map(item => item.textContent)).toEqual(['Según el dispositivo', 'Claro', 'Oscuro']);
    expect(options[2].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(options[2]);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Claro' }));
    await waitFor(() => expect(profile.update).toHaveBeenCalledWith({ theme: 'CLARO' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });

  it('F08.2: se usa con teclado, Escape cierra y devuelve el foco, y un clic fuera también cierra', async () => {
    render(<ThemeSwitcher signedIn={false} />);
    const toggle = screen.getByRole('button', { name: /^Tema:/ });
    fireEvent.keyDown(toggle, { key: 'ArrowDown' });
    const menu = screen.getByRole('menu', { name: 'Tema' });
    expect(document.activeElement.textContent).toBe('Según el dispositivo');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement.textContent).toBe('Claro');
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement.textContent).toBe('Oscuro');
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(toggle);
    fireEvent.click(toggle);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('sin sesión el selector no consulta el perfil', async () => {
    const profile = { get: vi.fn(), update: vi.fn() };
    render(<ThemeSwitcher signedIn={false} profile={profile} />);
    fireEvent.click(screen.getByRole('button', { name: /^Tema:/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Oscuro' }));
    await waitFor(() => expect(window.localStorage.getItem('ff-theme')).toBe('OSCURO'));
    expect(profile.get).not.toHaveBeenCalled(); expect(profile.update).not.toHaveBeenCalled();
  });

  it('F08.2: el menú «Mi cuenta» ya no tiene selector de tema', () => {
    render(<AccountMenu links={[{ href: '/mi-perfil', label: 'Mi perfil' }]} signedIn onLogout={vi.fn()} />);
    expect(screen.queryByLabelText('Tema')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Tema:/ })).toBeNull();
    expect(screen.getByText('Mi perfil')).toBeTruthy();
  });
});

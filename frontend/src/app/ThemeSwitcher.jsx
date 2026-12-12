import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { THEME_LABELS, THEME_VALUES, chooseTheme, readStoredTheme, syncThemeFromProfile } from './theme.js';

const ICONS = {
  CLARO: Sun,
  OSCURO: Moon,
  SISTEMA: Monitor,
};

function ThemeIcon({ value }) {
  const Icon = ICONS[value] ?? Monitor;
  return <Icon className="theme-icon" size={19} strokeWidth={2} aria-hidden="true" />;
}

/**
 * F08.2 / Spec 037: selector de tema con íconos Lucide en la cabecera.
 * Arranca según el dispositivo (prefers-color-scheme) y recuerda la elección en navegador y perfil.
 * Se cierra con Escape o clic fuera; navegable con flechas, Home y End.
 */
export function ThemeSwitcher({ signedIn = false, profile = null }) {
  const [theme, setTheme] = useState(() => readStoredTheme());
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const items = useRef([]);

  useEffect(() => {
    if (!signedIn || !profile) return undefined;
    let active = true;
    Promise.resolve().then(() => profile.get()).then(own => { if (active && own?.theme) setTheme(syncThemeFromProfile(own.theme)); }).catch(() => undefined);
    return () => { active = false; };
  }, [signedIn, profile]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (root.current && !root.current.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('touchstart', outside);
    items.current[Math.max(0, THEME_VALUES.indexOf(theme))]?.focus();
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('touchstart', outside); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function close(focusButton = true) { setOpen(false); if (focusButton) button.current?.focus(); }

  async function pick(value) {
    close();
    setTheme(await chooseTheme(value, { signedIn, profile }));
  }

  function onMenuKeyDown(event) {
    const index = items.current.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); items.current[(index + 1) % THEME_VALUES.length]?.focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); items.current[(index - 1 + THEME_VALUES.length) % THEME_VALUES.length]?.focus(); }
    else if (event.key === 'Home') { event.preventDefault(); items.current[0]?.focus(); }
    else if (event.key === 'End') { event.preventDefault(); items.current[THEME_VALUES.length - 1]?.focus(); }
    else if (event.key === 'Tab') setOpen(false);
  }

  return (
    <div className="theme-switcher" ref={root}>
      <button
        ref={button}
        type="button"
        className="theme-toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="theme-menu"
        aria-label={`Tema: ${THEME_LABELS[theme]}. Cambiar tema`}
        title={`Tema: ${THEME_LABELS[theme]}`}
        onClick={() => setOpen(value => !value)}
        onKeyDown={event => { if (event.key === 'ArrowDown' && !open) { event.preventDefault(); setOpen(true); } }}
      >
        <ThemeIcon value={theme} />
      </button>
      {open && (
        <ul id="theme-menu" className="theme-menu" role="menu" aria-label="Tema" onKeyDown={onMenuKeyDown}>
          {THEME_VALUES.map((value, index) => (
            <li key={value} role="none">
              <button
                ref={element => { items.current[index] = element; }}
                type="button"
                role="menuitemradio"
                aria-checked={theme === value}
                tabIndex={-1}
                onClick={() => void pick(value)}
              >
                <ThemeIcon value={value} />
                <span>{THEME_LABELS[value]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

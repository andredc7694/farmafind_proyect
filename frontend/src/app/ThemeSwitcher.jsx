import React, { useEffect, useRef, useState } from 'react';
import { THEME_LABELS, THEME_VALUES, chooseTheme, readStoredTheme, syncThemeFromProfile } from './theme.js';

const icons = {
  CLARO: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  OSCURO: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  SISTEMA: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
};
const Icon = ({ value }) => <svg className="theme-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"
  fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icons[value]}</svg>;

/**
 * F08.2 (D-02 A): ícono discreto en la cabecera que abre una lista con las tres opciones. Se cierra con Escape o con un
 * clic fuera; flechas para moverse. Con sesión se guarda en el perfil (`profile` = cliente de F01.1); sin sesión, solo en
 * el navegador. La lógica de guardado es la misma de F08.1 (`theme.js`).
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
  }, [open]); // el foco inicial usa el tema del momento de abrir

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

  return <div className="theme-switcher" ref={root}>
    <button ref={button} type="button" className="theme-toggle" aria-haspopup="menu" aria-expanded={open}
      aria-controls="theme-menu" aria-label={`Tema: ${THEME_LABELS[theme]}. Cambiar tema`} title={`Tema: ${THEME_LABELS[theme]}`}
      onClick={() => setOpen(value => !value)}
      onKeyDown={event => { if (event.key === 'ArrowDown' && !open) { event.preventDefault(); setOpen(true); } }}>
      <Icon value={theme} />
    </button>
    {open && <ul id="theme-menu" className="theme-menu" role="menu" aria-label="Tema" onKeyDown={onMenuKeyDown}>
      {THEME_VALUES.map((value, index) => <li key={value} role="none">
        <button ref={element => { items.current[index] = element; }} type="button" role="menuitemradio"
          aria-checked={theme === value} tabIndex={-1} onClick={() => void pick(value)}>
          <Icon value={value} /><span>{THEME_LABELS[value]}</span>
        </button>
      </li>)}
    </ul>}
  </div>;
}

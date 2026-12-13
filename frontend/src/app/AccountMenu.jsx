import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, UserCircle2 } from 'lucide-react';

/**
 * «Mi cuenta» desplegable: perfil, accesos personales/administrativos y cerrar sesión.
 * Solo presentación: el servidor autoriza cada acción. El tema vive en ThemeSwitcher.
 */
export function AccountMenu({ links, signedIn, loading = false, onLogout }) {
  const menu = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const outside = event => { if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false; };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, []);

  function onKeyDown(event) {
    if (event.key !== 'Escape' || !menu.current?.open) return;
    menu.current.open = false;
    menu.current.querySelector('summary')?.focus();
  }
  async function logout() {
    setFailed(false);
    try { await onLogout(); } catch { setFailed(true); }
  }

  return (
    <details ref={menu} className="account-menu" onKeyDown={onKeyDown}>
      <summary>
        <UserCircle2 size={18} strokeWidth={2} aria-hidden="true" />
        <span>Mi cuenta</span>
        <ChevronDown size={15} strokeWidth={2} aria-hidden="true" />
      </summary>
      <div className="account-menu-panel" aria-busy={loading || undefined}>
        {loading ? (
          <>
            <span className="visually-hidden" role="status">Cargando enlaces de Mi cuenta.</span>
            {links.map(link => <span key={link.href} className="account-menu-placeholder" aria-hidden="true"><span className="ff-skeleton" /></span>)}
          </>
        ) : links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
        {signedIn && (loading ? (
          <>
            <hr className="account-menu-divider" />
            <span className="account-menu-placeholder" aria-hidden="true"><span className="ff-skeleton account-menu-placeholder__logout" /></span>
          </>
        ) : (
          <>
            <hr className="account-menu-divider" />
            <button type="button" className="secondary-button ff-btn ff-btn--secondary" onClick={() => void logout()}>
              <LogOut size={16} strokeWidth={2} aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </>
        ))}
        {failed && <p role="alert">No se pudo cerrar la sesión. Inténtalo de nuevo.</p>}
      </div>
    </details>
  );
}

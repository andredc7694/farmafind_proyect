import React, { useEffect, useId, useRef, useState } from 'react';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';

/**
 * Spec 037: menú lateral propio colapsable para Panel de Farmacia y Panel de Administración.
 * - Escritorio (≥ 1024 px): barra lateral persistente colapsable (256 px ↔ 76 px).
 * - Pantallas angostas (< 1024 px): botón accesible de menú que abre cajón deslizable con Escape y retorno de foco.
 * - El botón de colapsar vive fuera de <nav> para mantener limpia la lista semántica de elementos navegables.
 */
export function SidebarLayout({
  title = 'Panel',
  subtitle = '',
  statusLabel = null,
  navLabel = 'Secciones',
  items = [],
  loading = false,
  activeId = null,
  onSelect = null,
  headerSlot = null,
  footerSlot = null,
  topActions = null,
  children,
  className = '',
}) {
  const drawerId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const triggerRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    closeRef.current?.focus();
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpen(false);
        setTimeout(() => triggerRef.current?.focus(), 0);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  function closeMobile(restoreFocus = false) {
    setMobileOpen(false);
    if (restoreFocus) setTimeout(() => triggerRef.current?.focus(), 0);
  }

  function handleSelect(item) {
    if (onSelect) onSelect(item.id);
    closeMobile(false);
  }

  return (
    <div className={`ff-sidebar-layout${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''} ${className}`.trim()}>
      <div className="ff-sidebar-mobilebar">
        <button
          ref={triggerRef}
          type="button"
          className="ff-icon-button ff-sidebar-trigger"
          aria-expanded={mobileOpen}
          aria-controls={drawerId}
          aria-label={`Abrir menú de ${title}`}
          onClick={() => setMobileOpen(value => !value)}
        >
          <Menu size={20} strokeWidth={2} aria-hidden="true" />
          <span>Menú</span>
        </button>
        <div className="ff-sidebar-mobilebar__title">
          <strong>{title}</strong>
          {subtitle && <span>{subtitle}</span>}
        </div>
        {topActions && <div className="ff-sidebar-mobilebar__actions">{topActions}</div>}
      </div>

      {mobileOpen && (
        <div
          className="ff-sidebar-backdrop"
          aria-hidden="true"
          onClick={() => closeMobile(true)}
        />
      )}

      <aside id={drawerId} className="ff-sidebar" aria-label={`Menú lateral de ${title}`}>
        <div className="ff-sidebar__head">
          <div className="ff-sidebar__brand" title={collapsed ? title : undefined}>
            <span className="ff-sidebar__brand-mark" aria-hidden="true">{title.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>
            <span className="ff-sidebar__brand-copy"><strong className="ff-sidebar__title">{title}</strong>
            {subtitle && <span className="ff-sidebar__subtitle">{subtitle}</span>}
            {statusLabel && <span className="ff-sidebar__status">{statusLabel}</span>}</span>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="ff-icon-button ff-sidebar__close"
            aria-label={`Cerrar menú de ${title}`}
            onClick={() => closeMobile(true)}
          >
            <X size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        {headerSlot && <div className="ff-sidebar__slot">{headerSlot}</div>}

        <nav aria-label={navLabel} className="ff-sidebar__nav" aria-busy={loading || undefined}>
          {loading && <span className="visually-hidden" role="status">Cargando enlaces autorizados.</span>}
          <ul className="ff-sidebar__list">
            {loading ? (
              <>
                <li><span className="ff-sidebar__item ff-sidebar__item--skeleton" aria-hidden="true"><span className="ff-skeleton ff-sidebar__skeleton-icon" /><span className="ff-skeleton ff-sidebar__skeleton-label" /></span></li>
                <li><span className="ff-sidebar__item ff-sidebar__item--skeleton" aria-hidden="true"><span className="ff-skeleton ff-sidebar__skeleton-icon" /><span className="ff-skeleton ff-sidebar__skeleton-label" /></span></li>
                <li><span className="ff-sidebar__item ff-sidebar__item--skeleton" aria-hidden="true"><span className="ff-skeleton ff-sidebar__skeleton-icon" /><span className="ff-skeleton ff-sidebar__skeleton-label" /></span></li>
                <li><span className="ff-sidebar__item ff-sidebar__item--skeleton" aria-hidden="true"><span className="ff-skeleton ff-sidebar__skeleton-icon" /><span className="ff-skeleton ff-sidebar__skeleton-label" /></span></li>
              </>
            ) : items.map(item => {
              const Icon = item.icon ?? null;
              const isCurrent = item.active ?? (activeId !== null && item.id === activeId);
              if (item.href) {
                return (
                  <li key={item.id ?? item.href}>
                    <a
                      href={item.href}
                      className="ff-sidebar__item"
                      aria-current={isCurrent ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      onClick={() => closeMobile(false)}
                    >
                      {Icon && <Icon size={18} strokeWidth={1.9} aria-hidden="true" className="ff-sidebar__icon" />}
                      <span className="ff-sidebar__label">{item.label}</span>
                    </a>
                  </li>
                );
              }
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="ff-sidebar__item"
                    aria-current={isCurrent ? 'true' : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={() => handleSelect(item)}
                  >
                    {Icon && <Icon size={18} strokeWidth={1.9} aria-hidden="true" className="ff-sidebar__icon" />}
                    <span className="ff-sidebar__label">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="ff-sidebar__footer">
          {footerSlot}
          <button type="button" className="ff-sidebar__item ff-sidebar__collapse" aria-pressed={collapsed}
            aria-label={collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'} title={collapsed ? 'Expandir menú' : 'Contraer menú'}
            onClick={() => setCollapsed(value => !value)}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
            <span className="ff-sidebar__label">{collapsed ? 'Expandir menú' : 'Contraer menú'}</span>
          </button>
        </div>
      </aside>

      <div className="ff-sidebar-main">
        {topActions && <div className="ff-sidebar-main__bar">{topActions}</div>}
        <div className="ff-sidebar-main__body">{children}</div>
      </div>
    </div>
  );
}

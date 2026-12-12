import React, { useId, useRef } from 'react';

/**
 * Spec 037: pestañas accesibles WAI-ARIA (tablist/tab) con navegación por flechas, Home y End.
 */
export function Tabs({
  tabs = [],
  activeId,
  onChange,
  ariaLabel = 'Secciones',
  variant = 'pill',
  className = '',
}) {
  const baseId = useId();
  const refs = useRef([]);
  const enabledIndexes = tabs
    .map((tab, index) => (tab.disabled ? -1 : index))
    .filter(index => index >= 0);

  function moveFocus(nextIndex) {
    if (nextIndex < 0 || nextIndex >= tabs.length) return;
    refs.current[nextIndex]?.focus();
    onChange?.(tabs[nextIndex].id);
  }

  function handleKeyDown(event, index) {
    if (!enabledIndexes.length) return;
    const pos = enabledIndexes.indexOf(index);
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(enabledIndexes[(pos + 1) % enabledIndexes.length]);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(enabledIndexes[(pos - 1 + enabledIndexes.length) % enabledIndexes.length]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(enabledIndexes[0]);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(enabledIndexes[enabledIndexes.length - 1]);
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`ff-tabs ff-tabs--${variant} ${className}`.trim()}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === activeId;
        const Icon = tab.icon ?? null;
        return (
          <button
            key={tab.id}
            ref={el => { refs.current[index] = el; }}
            id={`${baseId}-tab-${tab.id}`}
            type="button"
            role="tab"
            className="ff-tab"
            aria-selected={selected}
            aria-controls={tab.panelId}
            tabIndex={selected ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange?.(tab.id)}
            onKeyDown={event => handleKeyDown(event, index)}
          >
            {Icon && <Icon size={16} strokeWidth={1.9} aria-hidden="true" />}
            <span>{tab.label}</span>
            {tab.count !== undefined && tab.count !== null && (
              <span className="ff-tab__count">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

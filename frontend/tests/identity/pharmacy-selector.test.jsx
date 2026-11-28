import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PharmacySelector } from '../../src/identity/PharmacySelector.jsx';

const available = [
  { pharmacyId: 'a', pharmacyName: 'Farmacia A ficticia' },
  { pharmacyId: 'b', pharmacyName: 'Farmacia B ficticia' },
];

function markup(props = {}) {
  return renderToStaticMarkup(<PharmacySelector pharmacies={available} onSelect={vi.fn()} {...props} />);
}

describe('selector visual de farmacias propias', () => {
  it('muestra solo los establecimientos que entrega el caso de uso', () => {
    const html = markup({ pharmacies: [available[0]], activePharmacyId: 'a' });
    expect(html).toContain('Farmacia A ficticia');
    expect(html).not.toContain('Farmacia B ficticia');
    expect(html).toContain('aria-current="true"');
  });

  it('no expone establecimientos cuando la sesión está denegada o expirada', () => {
    for (const status of ['denied', 'expired']) {
      const html = markup({ status });
      expect(html).not.toContain('Farmacia A ficticia');
      expect(html).not.toContain('Farmacia B ficticia');
      expect(html).toContain('role="status"');
    }
  });

  it('F082-FR-014: sin farmacias no se muestra (ni al cargar); con una aparece; aviso corto solo si se pide', () => {
    expect(markup({ status: 'loading' })).toBe('');
    expect(markup({ pharmacies: [] })).toBe('');
    expect(markup({ pharmacies: [], emptyNotice: 'Esta área es para farmacias.' })).toContain('Esta área es para farmacias.');
    expect(markup({ pharmacies: [available[0]] })).toContain('Selecciona tu farmacia');
    expect(markup({ selectingPharmacyId: 'a' })).toContain('disabled=""');
  });

  it('delega la elección al controlador sin establecer permisos en el navegador', () => {
    const onSelect = vi.fn();
    const section = PharmacySelector({ pharmacies: [available[0]], onSelect });
    const list = section.props.children[1];
    const item = list.props.children[0];
    item.props.children.props.onClick();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('a');
  });
});

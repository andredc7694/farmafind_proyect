// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { ResultsMap } from '../../src/search/ResultsMap.jsx';
import { PharmacyMap } from '../../src/geolocation/PharmacyMap.jsx';
import { spreadLabels } from '../../src/search/label-spread.js';
import { createFakeLeaflet } from './fake-leaflet.js';

let observers;
beforeEach(() => {
  observers = [];
  vi.stubGlobal('ResizeObserver', class { constructor(cb) { this.cb = cb; this.disconnected = false; observers.push(this); }
    observe() {} disconnect() { this.disconnected = true; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const offer = (id, cents, latitud) => ({ medicamento: { id: 'm', nombreComercial: 'x' }, farmacia: { id, nombre: id, direccion: 'Jr. 1', ubicacion: { latitud, longitud: -74.2 } },
  precioReferencialCentavos: cents, distanciaKm: null });

describe('mapa: tamaño del contenedor', () => {
  it('ResultsMap llama a invalidateSize cuando el contenedor cambia de tamaño y se desconecta al desmontar', async () => {
    const fake = createFakeLeaflet();
    const view = render(<ResultsMap offers={[offer('a', 710, -13.16)]} loadLeaflet={fake.load} />);
    await waitFor(() => expect(observers).toHaveLength(1));
    const before = fake.log.invalidated;
    observers[0].cb([]);
    expect(fake.log.invalidated).toBe(before + 1);
    view.unmount();
    expect(observers[0].disconnected).toBe(true);
    observers[0].cb([]);
    expect(fake.log.invalidated).toBe(before + 1); // tras desmontar ya no se llama
  });
  it('PharmacyMap (páginas de farmacia) también observa el tamaño', async () => {
    const fake = createFakeLeaflet();
    const view = render(<PharmacyMap pharmacies={[{ id: 'a', nombre: 'A', direccion: 'Jr. 1', ubicacionVerificada: true, latitud: -13.16, longitud: -74.2 }]} loadLeaflet={fake.load} />);
    await waitFor(() => expect(observers).toHaveLength(1));
    observers[0].cb([]); expect(fake.log.invalidated).toBeGreaterThan(0);
    view.unmount(); expect(observers[0].disconnected).toBe(true);
  });
});

describe('mapa: etiquetas de precio que chocan', () => {
  it('spreadLabels deja en 0 las separadas y apila las cercanas', () => {
    expect(spreadLabels([{ x: 0, y: 100 }, { x: 200, y: 100 }])).toEqual([0, 0]);
    const lifts = spreadLabels([{ x: 100, y: 100 }, { x: 105, y: 104 }, { x: 98, y: 101 }]);
    expect(lifts.filter(value => value === 0)).toHaveLength(1);
    const tops = [100, 104, 101].map((y, i) => y - lifts[i]).sort((a, b) => a - b);
    expect(tops[1] - tops[0]).toBeGreaterThanOrEqual(22); expect(tops[2] - tops[1]).toBeGreaterThanOrEqual(22);
  });
  it('ResultsMap aplica el desplazamiento a las etiquetas de farmacias cercanas', async () => {
    const fake = createFakeLeaflet();
    fake.log.pixel = latlng => ({ x: 100, y: 100 + (latlng[0] + 13.16) * 1000 });
    render(<ResultsMap offers={[offer('a', 710, -13.16), offer('b', 205, -13.1599)]} loadLeaflet={fake.load} />);
    await waitFor(() => expect(fake.log.markers.every(marker => marker.element)).toBe(true));
    const lifts = fake.log.markers.map(marker => marker.element.style.getPropertyValue('--ff-label-lift'));
    expect(lifts.filter(value => value !== '0px')).toHaveLength(1);
  });
});

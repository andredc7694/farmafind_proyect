// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ChatBubble } from '../../src/assistant/ChatBubble.jsx';
import { QUICK_QUESTIONS } from '../../src/assistant/chat-suggestions.js';
import { publishSearchContext } from '../../src/search/search-context.js';

beforeEach(() => { window.sessionStorage.clear(); window.localStorage.clear(); publishSearchContext({}); });
afterEach(() => { cleanup(); document.body.removeAttribute('data-chat'); });

describe('Spec 035 · ChatBubble con fichas revisadas, cita de revisor y aviso actualizado (D-05 B)', () => {
  it('muestra el aviso fijo actualizado sobre IA externa sin historial ni datos personales y el botón «¿Para qué sirve…?»', () => {
    const client = { query: vi.fn() };
    render(<ChatBubble client={client} path="/" />);
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA/ }));

    expect(QUICK_QUESTIONS.some(q => q.label === '¿Para qué sirve…?')).toBe(true);
    const note = screen.getByText(/No da diagnósticos, tratamientos ni dosis/);
    expect(note.textContent).toContain('IA externa sin guardar historial');
    expect(note.textContent).toContain('no ingreses datos personales');
  });

  it('renderiza ficha revisada + almacenamiento + tarjetas con horario + cita con revisadoPor y fecha', async () => {
    const client = {
      query: vi.fn().mockResolvedValue({
        version: '2.2',
        estado: 'INFORMATIVA',
        proveedor: 'mock',
        respuesta:
          'Paracetamol — Para qué se usa: Analgésico de uso general.\nCondición de receta: Venta libre habitual.\nConserva en lugar fresco y seco, fuera del alcance de los niños, y revisa la fecha de vencimiento.',
        aviso: 'Información educativa general.',
        contexto: { medicamento: 'paracetamol' },
        tarjetas: [{
          etiqueta: 'Mismo principio activo y concentración',
          farmacia: { id: 'f1', nombre: 'Botica Huamanga', direccion: 'Av. Mariscal Cáceres 210' },
          producto: { id: 'm1', nombre: 'Paracetamol', concentracion: '500 mg', presentacion: 'blister x 10 tabletas' },
          precioCentavos: 180,
          distanciaKm: 0.4,
          horarioHoy: 'Abierto hasta 21:00',
          reservarUrl: '/reservations?pharmacyId=f1&medicationId=m1',
        }],
        verTodas: { texto: 'Ver todas en Buscar medicamentos', url: '/search?q=paracetamol' },
        fuentes: [{
          tipo: 'FICHA',
          titulo: 'Paracetamol',
          referencia: 'test://ficha/paracetamol',
          revisadoPor: 'Q.F. Revisor Ficticio TEST',
          revisadoEl: '2026-12-01',
        }],
      }),
    };

    render(<ChatBubble client={client} path="/" />);
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA/ }));
    fireEvent.change(screen.getByLabelText('Tu consulta'), { target: { value: '¿Para qué sirve el paracetamol?' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Enviar' }).closest('form'));

    const article = await screen.findByRole('article', { name: 'Respuesta 1' });
    fireEvent.click(within(article).getByRole('button', { name: 'Ver ficha completa' }));
    expect(article.textContent).toContain('fuera del alcance de los niños');
    expect(article.textContent).toContain('S/ 1.80');
    expect(article.textContent).toContain('Abierto hasta 21:00');
    expect(article.textContent).toContain('Mismo principio activo y concentración');
    const sourcesList = within(article).getByRole('list', { name: 'Fuentes' });
    expect(sourcesList.textContent).toContain('revisado por Q.F. Revisor Ficticio TEST');
    expect(sourcesList.textContent).toContain('2026-12-01');
  });
});

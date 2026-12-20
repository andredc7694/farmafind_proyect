// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ChatBubble } from '../../src/assistant/ChatBubble.jsx';
import { formatMedicationFichaLiteral, formatSymptomFichaLiteral } from '../../../backend/src/modules/asistente-ia/domain/ficha-model.ts';
import fichas from '../../../backend/src/modules/asistente-ia/data/fichas-aprobadas.json';

beforeEach(() => { window.sessionStorage.clear(); window.localStorage.clear(); });
afterEach(() => { cleanup(); document.body.removeAttribute('data-chat'); });

const citation = ficha => ({ tipo: 'FICHA', titulo: ficha.nombreVisible, referencia: ficha.fuenteReferencia,
  revisadoPor: ficha.revisadoPor, revisadoEl: ficha.revisadoEl });

async function ask(reply) {
  const client = { query: vi.fn().mockResolvedValue({ version: '2.2', estado: 'INFORMATIVA', contexto: {}, aviso: '', ...reply }) };
  render(<ChatBubble client={client} path="/" />);
  fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA/ }));
  fireEvent.change(screen.getByLabelText('Tu consulta'), { target: { value: 'consulta' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  const article = await screen.findByRole('article', { name: 'Respuesta 1' });
  const full = within(article).queryByRole('button', { name: 'Ver ficha completa' });
  if (full) fireEvent.click(full);
  return article;
}

describe('Spec 037 · Tanda B · burbuja FarmaIA', () => {
  it('ordena una ficha de síntoma real: sello con tema, texto, uso habitual, médico y revisor', async () => {
    const ficha = fichas.sintomas[0];
    const article = await ask({ respuesta: formatSymptomFichaLiteral(ficha), fuentes: [citation(ficha)] });
    const text = article.textContent;
    const order = ['Ficha revisada', ficha.textoFijoRevisado, 'Opciones de uso habitual', 'Acude al médico',
      ficha.cuandoAcudirMedico, 'Revisado por químico farmacéutico (CQFP)'].map(piece => text.indexOf(piece));
    expect(order.every(position => position >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).toContain(`· ${ficha.nombreVisible}`);
    expect(text).toContain(ficha.revisadoEl.split('-').reverse().join('/'));
    for (const option of ficha.opcionesUsoHabitual) expect(within(article).getByText(option)).toBeTruthy();
    expect(within(article).queryByRole('list', { name: 'Resultados' })).toBeNull();
  });

  it('en una ficha de medicamento real no pierde texto y no dice «cerca» sin distancia', async () => {
    const ficha = fichas.medicamentos[0];
    const card = { farmacia: { id: 'f1', nombre: 'Botica San Juan', direccion: 'Jr. Lima 1' },
      producto: { id: 'm1', nombre: 'Paracetamol', concentracion: '500 mg', presentacion: 'blíster x 10' },
      precioCentavos: 180, precioUnitarioRefCentavos: 18, distanciaKm: null, horarioHoy: null, reservarUrl: null };
    const article = await ask({ respuesta: formatMedicationFichaLiteral(ficha), fuentes: [citation(ficha)], tarjetas: [card] });
    const text = article.textContent;
    for (const piece of [ficha.paraQueSirve, ficha.advertenciasGenerales, ficha.cuandoConsultar, ficha.notaReceta, ficha.consejoAlmacenamiento.split(': ')[1]]) {
      expect(text).toContain(piece);
    }
    expect(within(article).getByRole('complementary', { name: 'Acude al médico' }).textContent).toContain(ficha.cuandoConsultar);
    expect(within(article).getByText('Más económico')).toBeTruthy();
    expect(text).not.toContain('cerca de ti');
    expect(text).toContain('S/ 1.80');
    expect(text).toContain('Equivale a S/ 0.18 c/u (referencia)');
  });

  it('la urgencia muestra el bloque rojo con SAMU 106 y sin productos', async () => {
    const article = await ask({ estado: 'URGENCIA', respuesta: 'Llama al SAMU 106.', fuentes: [], emergencia: {
      mensaje: 'Llama al SAMU 106.', numeros: [{ servicio: 'SAMU (Minsa)', numero: '106' }], fuentes: [], verificadoEl: '2026-11-27' } });
    const block = within(article).getByRole('region', { name: 'Emergencia' });
    expect(within(block).getByText('URGENCIA')).toBeTruthy();
    expect(within(block).getByRole('link', { name: /106/ }).getAttribute('href')).toBe('tel:106');
  });

  it('conserva el aviso legal completo en «Más información», con la línea corta visible', () => {
    render(<ChatBubble client={{ query: vi.fn() }} path="/" />);
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA/ }));
    expect(screen.getByRole('heading', { name: 'FarmaIA' })).toBeTruthy();
    expect(screen.getByText('Información general · sin diagnósticos ni dosis')).toBeTruthy();
    expect(screen.getByText('Emergencias: SAMU 106.')).toBeTruthy();
    const details = screen.getByText('Más información').closest('details');
    expect(details.textContent).toContain('No da diagnósticos, tratamientos ni dosis: consulta al químico farmacéutico. Emergencias: SAMU 106. Precios y disponibilidad referenciales. Consultas educativas generales pueden redactarse con IA externa sin guardar historial en el servidor: no ingreses datos personales ni historia clínica. La conversación se guarda solo en esta pestaña y se borra al cerrar el chat o la sesión.');
  });

  it('«Cerrar» descarta la conversación; «Minimizar» la conserva', async () => {
    await ask({ respuesta: 'Hola.', fuentes: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Minimizar el asistente' }));
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA \(1\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar y borrar la conversación' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Preguntar a FarmaIA' }));
    expect(screen.queryByRole('article')).toBeNull();
  });
});

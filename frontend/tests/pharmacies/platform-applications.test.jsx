// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';

const fullDetail={id:'synthetic-id',nombreComercial:'Farmacia TEST',estado:'PENDIENTE',version:1,solicitanteId:'u-1',
  contacto:'contacto@ficticio.test',direccion:'Calle TEST 123',departamento:'Ayacucho',provincia:'Huamanga',distrito:'Ayacucho',
  representante:'Representante Ficticio',ruc:'20000000001',documentos:[{id:'d1',tipo:'application/pdf',tamano:204800}]};
const client=vi.hoisted(()=>({
  listForReview:vi.fn(async()=>[{id:'synthetic-id',nombreComercial:'Farmacia TEST',estado:'PENDIENTE'}]),
  detailForReview:vi.fn(),
  decide:vi.fn(async()=>({})),
}));
vi.mock('../../src/pharmacies/application-client.js',()=>({
  createPharmacyApplicationClient:()=>client,
}));
import {PlatformApplications} from '../../src/pharmacies/PlatformApplications.jsx';

afterEach(()=>{cleanup();vi.clearAllMocks();});
const open=async()=>{client.detailForReview.mockResolvedValueOnce(fullDetail);render(<PlatformApplications/>);
  fireEvent.click(await screen.findByRole('button',{name:/Farmacia TEST/}));
  return screen.findByRole('heading',{level:2,name:'Farmacia TEST'});};

describe('F02.5 panel de revisión TEST (F08.2)',()=>{
  it('distingue lista vacía de carga inicial',async()=>{
    client.listForReview.mockResolvedValueOnce([]);
    render(<PlatformApplications/>);
    expect(await screen.findByText('No hay solicitudes visibles.')).toBeTruthy();
    expect(screen.queryByText(/Cargando solicitudes/)).toBeNull();
  });
  it('muestra denegación sin presentarla como lista vacía',async()=>{
    client.listForReview.mockRejectedValueOnce(new Error('No tienes permiso para esta operación.'));
    render(<PlatformApplications/>);
    expect(await screen.findByText(/no tiene permiso para revisar solicitudes/)).toBeTruthy();
    expect(screen.queryByText('No hay solicitudes visibles.')).toBeNull();
  });
  it('cada solicitud es una tarjeta con su estado como etiqueta de texto y hay leyenda de todos los estados',async()=>{
    render(<PlatformApplications/>);
    const card=await screen.findByRole('button',{name:/Farmacia TEST/});
    expect(within(card.closest('tr')).getByText('Pendiente').closest('.ff-badge').className).toContain('ff-badge--warning');
    const legend=screen.getByRole('region',{name:'¿Qué significa cada estado?'});
    for(const text of ['nadie la ha tomado todavía','Un revisor la tomó y ya puede decidir','vuelve a Pendiente',
      'el dueño ya puede entrar a su panel','no admite más decisiones','El dueño la retiró'])
      expect(within(legend).getByText(new RegExp(text))).toBeTruthy();
  });
  it('los filtros piden la lista con el parámetro estado existente y marcan el elegido',async()=>{
    render(<PlatformApplications/>);
    await screen.findByRole('button',{name:/Farmacia TEST/});
    expect(client.listForReview).toHaveBeenLastCalledWith(null);
    const enRevision=screen.getByRole('button',{name:'En revisión'});
    fireEvent.click(enRevision);
    await waitFor(()=>expect(client.listForReview).toHaveBeenLastCalledWith('EN_REVISION'));
    expect(enRevision.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button',{name:'Todas'}).getAttribute('aria-pressed')).toBe('false');
  });
  it('el detalle se abre visible, recibe el foco y muestra todos los datos de la API',async()=>{
    const title=await open();
    await waitFor(()=>expect(document.activeElement).toBe(title));
    const detail=title.closest('aside');
    for(const value of ['Representante Ficticio','contacto@ficticio.test','20000000001','Calle TEST 123','Huamanga','Ayacucho',
      'PDF · 200 KB']) expect(within(detail).getAllByText(value).length).toBeGreaterThan(0);
    fireEvent.click(within(detail).getByRole('button',{name:'Cerrar'}));
    expect(screen.queryByRole('heading',{level:2,name:'Farmacia TEST'})).toBeNull();
  });
  it('PENDIENTE solo ofrece «Tomar para revisar», con su explicación y motivo obligatorio',async()=>{
    await open();
    const take=screen.getByRole('button',{name:'Tomar para revisar'});
    expect(take.disabled).toBe(true);
    expect(screen.getByText(/La pasa a «En revisión»/)).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Aprobar'})).toBeNull();
    fireEvent.change(screen.getByLabelText(/Motivo/),{target:{value:'Datos completos'}});
    expect(take.disabled).toBe(false);
  });
  it('EN_REVISION ofrece Aprobar, Pedir corrección (OBSERVAR) y Rechazar; el éxito se anuncia como éxito',async()=>{
    client.detailForReview.mockResolvedValueOnce({...fullDetail,estado:'EN_REVISION',version:2});
    render(<PlatformApplications/>);
    fireEvent.click(await screen.findByRole('button',{name:/Farmacia TEST/}));
    await screen.findByRole('button',{name:'Aprobar'});
    expect(screen.getByRole('button',{name:'Rechazar'})).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Motivo/),{target:{value:'Falta la dirección exacta'}});
    fireEvent.click(screen.getByRole('button',{name:'Pedir corrección'}));
    await waitFor(()=>expect(client.decide).toHaveBeenCalledWith('synthetic-id','OBSERVAR',2,'Falta la dirección exacta'));
    const ok=await screen.findByText('Decisión registrada.');
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.className).toContain('notice-ok');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('pide confirmación antes de rechazar',async()=>{
    client.detailForReview.mockResolvedValueOnce({...fullDetail,estado:'EN_REVISION',version:2});
    render(<PlatformApplications/>);
    fireEvent.click(await screen.findByRole('button',{name:/Farmacia TEST/}));
    await screen.findByRole('button',{name:'Rechazar'});
    fireEvent.change(screen.getByLabelText(/Motivo/),{target:{value:'Falta documentación'}});
    fireEvent.click(screen.getByRole('button',{name:'Rechazar'}));
    expect(client.decide).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').className).toContain('confirm-dialog--danger');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Volver'}));
    expect(client.decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Rechazar'}));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Rechazar solicitud'}));
    await waitFor(()=>expect(client.decide).toHaveBeenCalledWith('synthetic-id','RECHAZAR',2,'Falta documentación'));
  });
  it('grafica los estados de las solicitudes recibidas',async()=>{
    client.listForReview.mockResolvedValueOnce([
      {id:'1',nombreComercial:'Uno',estado:'PENDIENTE'},
      {id:'2',nombreComercial:'Dos',estado:'OBSERVADA'},
      {id:'3',nombreComercial:'Tres',estado:'APROBADA'},
      {id:'4',nombreComercial:'Cuatro',estado:'RECHAZADA'},
    ]);
    render(<PlatformApplications/>);
    const chart=await screen.findByRole('img',{name:/Solicitudes por estado/});
    expect(chart.getAttribute('aria-label')).toMatch(/Pendiente 1.*Corrección pedida 1.*Aprobada 1.*Rechazada 1/);
  });
  it('no ofrece decisiones para una solicitud terminal',async()=>{
    client.detailForReview.mockResolvedValueOnce({...fullDetail,estado:'APROBADA',version:3});
    render(<PlatformApplications/>);
    fireEvent.click(await screen.findByRole('button',{name:/Farmacia TEST/}));
    expect(await screen.findByText(/no admite nuevas decisiones/)).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Aprobar'})).toBeNull();
  });
});

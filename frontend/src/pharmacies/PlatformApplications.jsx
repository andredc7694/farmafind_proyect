import React,{useEffect,useRef,useState} from 'react';
import { ConfirmDialog } from '../design/Primitives.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import {createPharmacyApplicationClient} from './application-client.js';

const client=createPharmacyApplicationClient();

/** F082-FR-010: estados en lenguaje sencillo. El tono solo cambia el color; el texto siempre acompaña. */
export const stateInfo={
  PENDIENTE:{label:'Pendiente',tone:'pending',text:'El dueño la envió y nadie la ha tomado todavía.'},
  EN_REVISION:{label:'En revisión',tone:'review',text:'Un revisor la tomó y ya puede decidir.'},
  OBSERVADA:{label:'Corrección pedida',tone:'observed',text:'Se devolvió al dueño para que corrija; al reenviarla vuelve a Pendiente.'},
  APROBADA:{label:'Aprobada',tone:'approved',text:'Se creó la farmacia y el dueño ya puede entrar a su panel. Es final.'},
  RECHAZADA:{label:'Rechazada',tone:'rejected',text:'No se aprobó y no admite más decisiones. Es final.'},
  CANCELADA:{label:'Cancelada',tone:'neutral',text:'El dueño la retiró. Es final.'},
  BORRADOR:{label:'Borrador',tone:'neutral',text:'El dueño todavía no la envía.'},
};
const legendOrder=['PENDIENTE','EN_REVISION','OBSERVADA','APROBADA','RECHAZADA','CANCELADA'];
const filters=[[null,'Todas'],['PENDIENTE','Pendientes'],['EN_REVISION','En revisión'],['OBSERVADA','Corrección pedida'],
  ['APROBADA','Aprobadas'],['RECHAZADA','Rechazadas'],['CANCELADA','Canceladas']];

/** F082-FR-011: mismas acciones y reglas de F02.5, con nombres normales y qué hace cada una. */
const actionInfo={
  INICIAR_REVISION:{label:'Tomar para revisar',text:'La pasa a «En revisión» a tu nombre para que puedas decidir.',tone:'primary'},
  APROBAR:{label:'Aprobar',text:'Crea la farmacia y le da acceso al dueño.',tone:'primary'},
  OBSERVAR:{label:'Pedir corrección',text:'La devuelve al dueño con tu motivo para que la corrija y la reenvíe.',tone:'secondary'},
  RECHAZAR:{label:'Rechazar',text:'Cierra la solicitud sin crear la farmacia. No se puede deshacer.',tone:'danger'},
};
const actionsByState={
  PENDIENTE:['INICIAR_REVISION'],
  EN_REVISION:['APROBAR','OBSERVAR','RECHAZAR'],
};

const badgeTones={pending:'warning',observed:'warning',review:'info',approved:'success',rejected:'danger',neutral:'neutral'};
const documentTypes={'application/pdf':'PDF','image/jpeg':'Imagen JPG','image/png':'Imagen PNG'};

export function StateBadge({estado}){
  const info=stateInfo[estado]??{label:estado,tone:'neutral'};
  return <StatusBadge tone={badgeTones[info.tone]}>{info.label}</StatusBadge>;
}

const sizeText=bytes=>bytes>=1048576?`${(bytes/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(bytes/1024))} KB`;

export function PlatformApplications(){
  const [items,setItems]=useState([]);const [detail,setDetail]=useState(null);
  const [message,setMessage]=useState(null);const [busy,setBusy]=useState(false);
  const [listStatus,setListStatus]=useState('loading');
  const [detailStatus,setDetailStatus]=useState('idle');
  const [reason,setReason]=useState('');
  const [filter,setFilter]=useState(null);
  const [confirmReject,setConfirmReject]=useState(false);
  const detailTitle=useRef(null);
  async function reload(estado=filter){
    setListStatus('loading');
    try{setItems(await client.listForReview(estado));setListStatus('ready');}
    catch(error){setItems([]);setListStatus(error?.message?.includes('permiso')?'denied':'error');throw error;}
  }
  useEffect(()=>{reload(filter).catch(error=>setMessage({kind:'error',text:error.message}));},[filter]);
  useEffect(()=>{if(detail)detailTitle.current?.focus();},[detail?.id]);
  async function openDetail(id){
    setDetail(null);setDetailStatus('loading');setMessage(null);setReason('');
    try{setDetail(await client.detailForReview(id));setDetailStatus('ready');}
    catch(error){setDetailStatus('error');setMessage({kind:'error',text:error?.message||'No se pudo abrir la solicitud.'});}
  }
  function closeDetail(){setDetail(null);setDetailStatus('idle');setReason('');}
  async function action(work){setBusy(true);setMessage(null);try{
    await work();await reload();setDetail(null);setDetailStatus('idle');setReason('');
    setMessage({kind:'ok',text:'Decisión registrada.'});
  }catch(error){setMessage({kind:'error',text:error.message||'No se pudo completar la solicitud.'});}
  finally{setBusy(false);}}
  const allowed=detail?actionsByState[detail.estado]:null;
  const reasonOk=reason.trim().length>=8;
  return <main className="page-stack review-page">
    <header className="page-intro"><h1>Revisar solicitudes de farmacias</h1>
      <p>Revisa los datos que envió cada dueño y decide.</p></header>
    {message&&<p className={message.kind==='ok'?'notice-ok':'notice-error'} role={message.kind==='ok'?'status':'alert'}>{message.text}</p>}
    {listStatus==='ready'&&<LazyChartCanvas type="doughnut" title="Solicitudes por estado" subtitle={filter?'Solicitudes del filtro seleccionado':'Solicitudes visibles'} labels={legendOrder.map(estado=>stateInfo[estado].label)} datasets={[{label:'Solicitudes',data:legendOrder.map(estado=>items.filter(item=>item.estado===estado).length),colors:['amber','cyan','amber','jade','danger','neutral']}]} />}
    {listStatus==='loading'&&<div className="chart-placeholder" aria-hidden="true"><SkeletonCard lines={2}/></div>}
    <section className="state-legend" aria-labelledby="legend-title">
      <h2 id="legend-title">¿Qué significa cada estado?</h2>
      <dl>{legendOrder.map(estado=><div key={estado}><dt><StateBadge estado={estado}/></dt><dd>{stateInfo[estado].text}</dd></div>)}</dl>
    </section>
    <div className="filter-bar" role="group" aria-label="Filtrar solicitudes por estado">
      {filters.map(([value,label])=><button type="button" key={label} aria-pressed={filter===value}
        onClick={()=>{setFilter(value);closeDetail();}}>{label}</button>)}
    </div>
    <div className={`review-layout${detail||detailStatus==='loading'?' has-detail':''}`}>
      <section className="card review-list" aria-labelledby="review-list-title">
        <h2 id="review-list-title">Solicitudes{listStatus==='ready'?` (${items.length})`:''}</h2>
        {listStatus==='loading'&&<p role="status">Cargando solicitudes…</p>}
        {listStatus==='ready'&&!items.length&&<p>No hay solicitudes visibles{filter?' con este estado':''}.</p>}
        {listStatus==='denied'&&<p role="status">Tu cuenta no tiene permiso para revisar solicitudes.</p>}
        {listStatus==='error'&&<p role="status">No se pudo cargar la lista. Comprueba la conexión.</p>}
        {items.length>0&&<ResponsiveTable className="applications-table" caption="Solicitudes de farmacias" rows={items} columns={[
          {key:'nombreComercial',label:'Farmacia'},
          {key:'estado',label:'Estado',render:item=><StateBadge estado={item.estado}/>},
          {key:'action',label:'Detalle',render:item=><button type="button" className="secondary-button" aria-label={`Ver detalle de ${item.nombreComercial}`} aria-current={detail?.id===item.id?'true':undefined} disabled={detailStatus==='loading'} onClick={()=>void openDetail(item.id)}>Ver detalle</button>},
        ]}/>}

      </section>
      {detailStatus==='loading'&&<p className="card review-detail" role="status">Cargando solicitud…</p>}
      {detail&&<aside className="card review-detail" aria-labelledby="review-detail-title">
        <div className="detail-head">
          <h2 id="review-detail-title" tabIndex={-1} ref={detailTitle}>{detail.nombreComercial}</h2>
          <button type="button" className="secondary-button" onClick={closeDetail}>Cerrar</button>
        </div>
        <p><StateBadge estado={detail.estado}/> <span className="card-hint">{stateInfo[detail.estado]?.text}</span></p>
        <dl className="detail-grid">
          <div><dt>Representante</dt><dd>{detail.representante||'—'}</dd></div>
          <div><dt>Contacto</dt><dd>{detail.contacto||'—'}</dd></div>
          {detail.ruc&&<div><dt>RUC</dt><dd>{detail.ruc}</dd></div>}
          <div><dt>Dirección</dt><dd>{detail.direccion||'—'}</dd></div>
          <div><dt>Distrito</dt><dd>{detail.distrito||'—'}</dd></div>
          <div><dt>Provincia</dt><dd>{detail.provincia||'—'}</dd></div>
          <div><dt>Departamento</dt><dd>{detail.departamento||'—'}</dd></div>
        </dl>
        <h3>Documentos adjuntos</h3>
        {detail.documentos?.length?<ul>{detail.documentos.map(doc=><li key={doc.id}>{documentTypes[doc.tipo]??'Documento'} · {sizeText(doc.tamano)}</li>)}</ul>
          :<p className="card-hint">Sin documentos adjuntos.</p>}
        {allowed?<form className="decision-form" onSubmit={event=>event.preventDefault()}>
          <h3>Tu decisión</h3>
          <label htmlFor="review-reason">Motivo (el dueño lo verá; de 8 a 500 caracteres)</label>
          <textarea id="review-reason" value={reason} minLength={8} maxLength={500} aria-describedby="review-reason-hint"
            onChange={event=>setReason(event.target.value)}/>
          <p id="review-reason-hint" className="card-hint">{reasonOk?'Listo: elige una acción.':'Escribe el motivo para activar los botones.'}</p>
          <div className="decision-actions">{allowed.map(accion=><div key={accion} className="decision-action">
            <button type="button" className={actionInfo[accion].tone==='secondary'?'secondary-button':`action-${actionInfo[accion].tone}`} aria-describedby={`help-${accion}`}
              disabled={busy||!reasonOk}
              onClick={()=>accion==='RECHAZAR'?setConfirmReject(true):void action(()=>client.decide(detail.id,accion,detail.version,reason))}>{actionInfo[accion].label}</button>
            <span id={`help-${accion}`} className="card-hint">{actionInfo[accion].text}</span>
          </div>)}</div>
        </form>:<p role="status">Esta solicitud no admite nuevas decisiones desde el panel.</p>}
      </aside>}
    </div>
    <ConfirmDialog open={confirmReject} title="Rechazar solicitud" description="Esta decisión cierra la solicitud y no se puede deshacer." variant="danger" confirmLabel="Rechazar solicitud" busy={busy} onCancel={()=>setConfirmReject(false)} onConfirm={()=>{setConfirmReject(false);if(detail)void action(()=>client.decide(detail.id,'RECHAZAR',detail.version,reason));}} />
  </main>;
}

import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, Info, RotateCcw, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { createConversationClient } from './conversation-client.js';
import { QUICK_QUESTIONS, bubbleHiddenOn, readMinimized, writeMinimized } from './chat-suggestions.js';
import { inferDosageForm, parseStructuredReply } from './chat-response-parser.js';
import { CHAT_CLEARED_EVENT, readChatHistory, writeChatHistory } from './chat-history.js';
import { placeForAssistant, readSearchContext, subscribeSearchContext } from '../search/search-context.js';
import { formatSaleOption, formatUnitRefPrice } from '../shared/fractional-format.js';
import { DosageFormIllustration } from '../design/illustrations/DosageFormIllustration.jsx';

const defaultClient = createConversationClient();
export const OPEN_CHAT_EVENT = 'farmafind:open-chat';
const isTouch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;

/** Enter envía en computadora; Shift+Enter y las pantallas táctiles hacen salto de línea. No corta la composición (IME). */
export function sendsWithEnter(event, touch = isTouch()) {
  return event.key === 'Enter' && !event.shiftKey && !touch && !event.nativeEvent?.isComposing && event.keyCode !== 229;
}

const soles = cents => `S/ ${(cents / 100).toFixed(2)}`;
const km = value => `${value.toLocaleString('es-PE', { maximumFractionDigits: 1 })} km`;
const shortDate = iso => /^\d{4}-\d{2}-\d{2}/.test(String(iso ?? '')) ? String(iso).slice(0, 10).split('-').reverse().join('/') : '';

/** Aviso legal completo del asistente: se muestra entero bajo «Más información». */
const LEGAL_NOTICE = 'No da diagnósticos, tratamientos ni dosis: consulta al químico farmacéutico. Emergencias: SAMU 106. Precios y disponibilidad referenciales. Consultas educativas generales pueden redactarse con IA externa sin guardar historial en el servidor: no ingreses datos personales ni historia clínica. La conversación se guarda solo en esta pestaña y se borra al cerrar el chat o la sesión.';

function Sources({ sources }) {
  if (!sources?.length) return null;
  return (
    <details className="chat-sources">
      <summary>Fuentes ({sources.length})</summary>
      <ul aria-label="Fuentes">
        {sources.map((source, i) => (
          <li key={`${source.referencia}-${i}`}>
            {source.titulo} · {source.referencia}
            {source.revisadoPor ? ` · revisado por ${source.revisadoPor}` : ''} · revisado {source.revisadoEl}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** D-08: bloque de emergencia, siempre solo (nunca con tarjetas ni botones de producto). */
function Emergency({ notice }) {
  return (
    <section className="chat-emergency" aria-label="Emergencia">
      <p className="chat-emergency-title"><AlertTriangle size={16} strokeWidth={2.4} aria-hidden="true" /><strong>URGENCIA</strong></p>
      <p><strong>{notice.mensaje}</strong></p>
      <ul className="chat-emergency-numbers">
        {notice.numeros.map(item => (
          <li key={item.numero}>
            <a href={`tel:${item.numero}`}>Llamar al {item.numero} · {item.servicio}</a>
          </li>
        ))}
      </ul>
      <p className="chat-emergency-source">
        Fuente: {notice.fuentes.map((source, i) => (
          <React.Fragment key={source.url}>
            {i > 0 && ' · '}
            <a href={source.url} target="_blank" rel="noreferrer">{source.titulo}</a>
          </React.Fragment>
        ))} (verificado el {notice.verificadoEl}).
      </p>
    </section>
  );
}

/** FR-005 / Spec 037 (Fase 2 · T016): tarjetas de oferta: forma, producto y nivel, farmacia y distancia, precio. */
export function AssistantCards({ cards }) {
  return (
    <ul className="chat-cards" aria-label="Resultados">
      {cards.map(card => {
        const product = card.producto;
        const options = Array.isArray(card.opcionesVenta) ? card.opcionesVenta : [];
        const hasDistance = card.distanciaKm !== null && card.distanciaKm !== undefined;
        const brand = product && [product.marca, product.laboratorio].filter(Boolean).join(' · ');
        return (
          <li key={`${card.farmacia.id}-${product?.id ?? 'farmacia'}`} className="chat-card">
            <div className="chat-card-top">
              {product && (
                <span className="chat-card-visual">
                  <DosageFormIllustration formaFarmaceutica={inferDosageForm(product)} size={30} />
                </span>
              )}
              <div className="chat-card-info">
                {card.etiqueta && <p className="chat-card-label">{card.etiqueta}</p>}
                {product && (
                  <p className="chat-card-product">
                    <strong>{product.nombre} {product.concentracion}</strong> · {product.presentacion}
                  </p>
                )}
                {brand && <p className="chat-card-brand">{brand}</p>}
                <p className="chat-card-pharmacy">
                  {card.farmacia.nombre}
                  {hasDistance ? ` · ${km(card.distanciaKm)}` : card.farmacia.direccion && ` · ${card.farmacia.direccion}`}
                  {card.horarioHoy && ` · ${card.horarioHoy}`}
                </p>
              </div>
              <p className="chat-card-facts">
                {options.length > 0
                  ? options.map(option => <span key={formatSaleOption(option)} className="chat-card-price">{formatSaleOption(option)}</span>)
                  : card.precioCentavos !== null && <span className="chat-card-price">{soles(card.precioCentavos)}</span>}
                {card.precioUnitarioRefCentavos !== undefined && card.precioUnitarioRefCentavos !== null && (
                  <span className="chat-card-unit-ref">{formatUnitRefPrice(card.precioUnitarioRefCentavos)}</span>
                )}
              </p>
            </div>
            {card.reservarUrl && (
              <a className="chat-card-action" href={card.reservarUrl} aria-label={`Reservar ${product?.nombre ?? ''} en ${card.farmacia.nombre}`}>
                Reservar
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Línea de la ficha con su rótulo («Para qué se usa: …») resaltado, sin cambiar el texto. */
function ReplyLine({ line, className = 'chat-reply-text' }) {
  const match = /^([^:.]{3,60}):\s+(.*)$/.exec(line);
  return <p className={className}>{match ? <><strong>{match[1]}:</strong> {match[2]}</> : line}</p>;
}

const DEFAULT_MEDICAL_ADVICE = 'Consulta al médico o químico farmacéutico si los síntomas persisten, empeoran o tienes dudas sobre tu caso.';

/** Spec 037 (T016): sello Ficha revisada -> texto -> uso habitual -> Acude al médico -> tarjetas -> revisor. */
function StructuredAnswerBody({ answer, busy, onSend }) {
  const parsed = parseStructuredReply(answer);
  const source = parsed.reviewedSource;
  const cards = answer.tarjetas ?? [];
  const nearby = cards.length > 0 && cards.every(card => card.distanciaKm !== null && card.distanciaKm !== undefined);
  // «(CQFP)» solo se afirma cuando la propia ficha identifica al revisor con ese registro.
  const reviewer = source?.revisadoPor
    ? (/CQFP/i.test(source.revisadoPor) ? 'Revisado por químico farmacéutico (CQFP)' : `Revisado por ${source.revisadoPor}`)
    : '';
  // Ficha corta: resumen y derivación al profesional; el texto completo se abre a pedido.
  const [expanded, setExpanded] = useState(false);
  const mainLines = parsed.mainText.split('\n').filter(Boolean);
  const short = Boolean(source) && !expanded
    && (mainLines.length > 1 || (mainLines[0]?.length ?? 0) > 120 || parsed.options.length > 0 || parsed.medicalAlerts.length > 0);
  return (
    <>
      {source && (
        <p className="chat-reviewed-badge">
          <ShieldCheck size={14} strokeWidth={2.4} aria-hidden="true" />
          <span>Ficha revisada</span>
          {parsed.topic && <span className="chat-reviewed-topic">· {parsed.topic}</span>}
        </p>
      )}

      {short ? (
        <>
          {mainLines[0] && <ReplyLine line={mainLines[0]} className="chat-reply-text chat-reply-summary" />}
          <p className="chat-short-advice">{DEFAULT_MEDICAL_ADVICE}</p>
          <button type="button" className="ff-btn ff-btn--secondary chat-full-button" onClick={() => setExpanded(true)}>Ver ficha completa</button>
        </>
      ) : source
        ? mainLines.map((line, i) => <ReplyLine key={i} line={line} />)
        : parsed.mainText && <p className="chat-reply-text">{parsed.mainText}</p>}

      {!short && parsed.options.length > 0 && (
        <section className="chat-usual">
          <h3 className="chat-section-kicker">Opciones de uso habitual</h3>
          <ul>{parsed.options.map(option => <li key={option}>{option}</li>)}</ul>
        </section>
      )}

      {!short && (parsed.medicalAlerts.length > 0 || parsed.showDefaultMedicalAlert) && (
        <aside className="chat-medical-alert" aria-label="Acude al médico">
          <p className="chat-medical-alert-title">
            <AlertTriangle size={15} strokeWidth={2.2} aria-hidden="true" />
            <strong>Acude al médico</strong>
          </p>
          {parsed.medicalAlerts.length > 0 ? (
            parsed.medicalAlerts.map((line, i) => <p key={i}>{line}</p>)
          ) : (
            <p>{DEFAULT_MEDICAL_ADVICE}</p>
          )}
        </aside>
      )}

      {cards.length > 0 && (
        <div className="chat-cards-section">
          {source && <h3 className="chat-section-kicker">{nearby ? 'Más económico cerca de ti' : 'Más económico'}</h3>}
          <AssistantCards cards={cards} />
        </div>
      )}

      {answer.opciones?.length > 0 && (
        <ul className="chat-options" aria-label="Elige una opción">
          {answer.opciones.map(option => (
            <li key={option.consulta}>
              <button type="button" onClick={() => onSend(option.consulta)} disabled={busy}>{option.texto}</button>
            </li>
          ))}
        </ul>
      )}
      {answer.sugerencia && (
        <p>
          <button type="button" className="chat-proposal" onClick={() => onSend(answer.sugerencia.consulta)} disabled={busy}>
            {answer.sugerencia.texto}
          </button>
        </p>
      )}
      {answer.verTodas && <p><a href={answer.verTodas.url}>{answer.verTodas.texto}</a></p>}
      {answer.respuesta.includes('Ver farmacias en el mapa') && <p><a href="/search?vista=mapa">Ver farmacias en el mapa</a></p>}
      {source && (reviewer || shortDate(source.revisadoEl)) && (
        <p className="chat-reviewed-meta">{[reviewer, shortDate(source.revisadoEl)].filter(Boolean).join(' · ')}</p>
      )}
      <Sources sources={answer.fuentes} />
    </>
  );
}

/**
 * F06.2 / Spec 037 (Fase 2 · T016): burbuja flotante FarmaIA en páginas públicas con respuesta ordenada.
 */
export function ChatBubble({ client = defaultClient, path = typeof window === 'undefined' ? '/' : window.location.pathname }) {
  const panelId = useId();
  const buttonRef = useRef(null);
  const fieldRef = useRef(null);
  const logRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [minimizedBefore, setMinimizedBefore] = useState(() => readMinimized());
  const [query, setQuery] = useState('');
  const [stored] = useState(readChatHistory);
  const [answers, setAnswers] = useState(stored.answers);
  const [context, setContext] = useState(stored.context);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [screen, setScreen] = useState(() => readSearchContext());
  const hidden = bubbleHiddenOn(path);
  const onSearch = /^\/search/.test(path) && screen.term !== '';

  useEffect(() => subscribeSearchContext(setScreen), []);
  useEffect(() => { writeChatHistory(answers, context); }, [answers, context]);
  useEffect(() => {
    const clear = () => { setAnswers([]); setContext({}); setQuery(''); setError(''); };
    window.addEventListener(CHAT_CLEARED_EVENT, clear);
    return () => window.removeEventListener(CHAT_CLEARED_EVENT, clear);
  }, []);
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.body.setAttribute('data-chat', open ? 'open' : 'closed');
    return () => document.body.removeAttribute('data-chat');
  }, [open]);
  useEffect(() => { if (open) fieldRef.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = event => { if (event.key === 'Escape') minimize(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => {
    const show = () => expand();
    window.addEventListener(OPEN_CHAT_EVENT, show);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, show);
  }, []);
  useEffect(() => { const log = logRef.current; if (log) log.scrollTop = log.scrollHeight; }, [open, answers, pending, error]);

  if (hidden) return null;
  function expand() { setOpen(true); writeMinimized(false); setMinimizedBefore(false); }
  function minimize() { setOpen(false); writeMinimized(true); setMinimizedBefore(true); setTimeout(() => buttonRef.current?.focus(), 0); }

  async function send(text = query.trim()) {
    if (!text || busy) return;
    const outgoing = context.distrito || context.punto ? context : { ...context, ...placeForAssistant(screen.place) };
    setBusy(true); setError(''); setPending(text); setQuery('');
    try {
      const result = await client.query(text, outgoing);
      setAnswers(previous => [...previous, { question: text, ...result }]);
      setContext(result.contexto ?? {});
    } catch (cause) {
      setQuery(text);
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la consulta.');
    } finally { setPending(null); setBusy(false); fieldRef.current?.focus(); }
  }

  function restart() { setAnswers([]); setContext({}); setQuery(''); setError(''); fieldRef.current?.focus(); }
  /** Cerrar descarta la conversación; minimizar la conserva. */
  function close() { restart(); minimize(); }
  function fill(text) {
    setQuery(text);
    const field = fieldRef.current;
    if (field) { field.focus(); setTimeout(() => field.setSelectionRange(text.length, text.length), 0); }
  }
  const quick = item => (item.send ? send(item.send) : fill(item.fill));
  const proposal = onSearch ? { texto: '¿Quieres ver el más barato cerca de ti?', consulta: `${screen.term} más barato cerca` } : null;
  const toggleLabel = `Preguntar a FarmaIA${answers.length > 0 ? ` (${answers.length})` : ''}`;

  return (
    <div className="chat-bubble">
      {open && (
        <section id={panelId} className="chat-panel" role="dialog" aria-modal="false" aria-labelledby={`${panelId}-title`}>
          <header className="chat-header">
            <span className="chat-avatar" aria-hidden="true"><Sparkles size={22} strokeWidth={2} /></span>
            <div className="chat-title">
              <h2 id={`${panelId}-title`}>FarmaIA</h2>
              <p><span className="chat-status-dot" aria-hidden="true" />Información general · sin diagnósticos ni dosis</p>
            </div>
            {answers.length > 0 && (
              <button type="button" className="chat-icon" onClick={restart} disabled={busy} aria-label="Nueva conversación" title="Nueva conversación">
                <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="chat-icon" onClick={minimize} aria-label="Minimizar el asistente" title="Minimizar">
              <ChevronDown size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <button type="button" className="chat-icon" onClick={close} disabled={busy} aria-label="Cerrar y borrar la conversación" title="Cerrar y borrar la conversación">
              <X size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </header>

          <div className="chat-log" ref={logRef} role="log" aria-live="polite" aria-label="Conversación" tabIndex={0}>
            <div className="chat-message chat-assistant">
              <p>¡Hola! Puedo comparar precios referenciales, buscar farmacias cercanas o abiertas ahora y mostrarte productos con el mismo principio activo.</p>
              <ul className="chat-suggestions" aria-label="Preguntas rápidas">
                {QUICK_QUESTIONS.map(item => (
                  <li key={item.label}>
                    <button type="button" onClick={() => quick(item)} disabled={busy && Boolean(item.send)}>{item.label}</button>
                  </li>
                ))}
              </ul>
              {proposal && (
                <p>
                  <button type="button" className="chat-proposal" onClick={() => send(proposal.consulta)} disabled={busy}>
                    {proposal.texto}
                  </button>
                </p>
              )}
            </div>

            {answers.map((answer, index) => (
              <article key={index} className="chat-answer" aria-label={`Respuesta ${index + 1}`}>
                <div className="chat-message chat-user"><span className="visually-hidden">Tú: </span><p>{answer.question}</p></div>
                <div className="chat-message chat-assistant chat-answer-card">
                  <span className="visually-hidden">Asistente: </span>
                  {answer.emergencia ? <Emergency notice={answer.emergencia} /> : <StructuredAnswerBody answer={answer} busy={busy} onSend={send} />}
                </div>
              </article>
            ))}

            {pending && (
              <>
                <div className="chat-message chat-user"><span className="visually-hidden">Tú: </span><p>{pending}</p></div>
                <div className="chat-message chat-assistant chat-typing" role="status">
                  <span className="visually-hidden">El asistente está escribiendo</span>
                  <span aria-hidden="true">•</span><span aria-hidden="true">•</span><span aria-hidden="true">•</span>
                </div>
              </>
            )}
            {error && <p role="alert" className="chat-error">{error} <a href="/search">Ir a búsqueda pública</a></p>}
          </div>

          <form className="chat-form" onSubmit={event => { event.preventDefault(); void send(); }}>
            <div className="chat-field">
            <label htmlFor={`${panelId}-q`} className="visually-hidden">Tu consulta</label>
            <textarea
              id={`${panelId}-q`}
              ref={fieldRef}
              value={query}
              maxLength="500"
              rows="1"
              required
              placeholder="Escribe tu consulta"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => { if (sendsWithEnter(event)) { event.preventDefault(); void send(); } }}
            />
            <button type="submit" className="chat-send" disabled={busy} aria-label="Enviar">
              <Send size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
            </div>
          </form>
          <div className="chat-note">
            <p className="chat-privacy">No escribas datos personales como tu nombre, DNI o diagnósticos.</p>
            <p>Emergencias: SAMU 106.</p>
            <details>
              <summary><Info size={14} strokeWidth={2} aria-hidden="true" />Más información</summary>
              <p>{LEGAL_NOTICE}</p>
            </details>
          </div>
        </section>
      )}

      {!open && (
        <button ref={buttonRef} type="button" className="chat-toggle" aria-expanded="false" aria-controls={panelId} onClick={expand} aria-label={toggleLabel}>
          <Sparkles size={19} strokeWidth={2} aria-hidden="true" />
          <span className="chat-toggle-label">
            {onSearch && !minimizedBefore && answers.length === 0 ? '¿Quieres ver el más barato cerca de ti?' : toggleLabel}
          </span>
        </button>
      )}
    </div>
  );
}

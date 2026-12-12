import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, MessageSquare, Minus, RotateCcw, Send, ShieldCheck } from 'lucide-react';
import { createConversationClient } from './conversation-client.js';
import { QUICK_QUESTIONS, bubbleHiddenOn, readMinimized, writeMinimized } from './chat-suggestions.js';
import { inferDosageForm, parseStructuredReply } from './chat-response-parser.js';
import { placeForAssistant, readSearchContext, subscribeSearchContext } from '../search/search-context.js';
import { formatSaleOption, formatUnitRefPrice } from '../shared/fractional-format.js';
import { DosageFormIllustration } from '../design/illustrations/DosageFormIllustration.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';

const defaultClient = createConversationClient();
export const OPEN_CHAT_EVENT = 'farmafind:open-chat';
const isTouch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;

/** Enter envía en computadora; Shift+Enter y las pantallas táctiles hacen salto de línea. No corta la composición (IME). */
export function sendsWithEnter(event, touch = isTouch()) {
  return event.key === 'Enter' && !event.shiftKey && !touch && !event.nativeEvent?.isComposing && event.keyCode !== 229;
}

const soles = cents => `S/ ${(cents / 100).toFixed(2)}`;
const km = value => `${value.toLocaleString('es-PE', { maximumFractionDigits: 1 })} km`;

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

/** FR-005 / Spec 037 (Fase 2 · T016): tarjetas de los más baratos cerca con ilustración SVG y venta fraccionada. */
export function AssistantCards({ cards }) {
  return (
    <ul className="chat-cards" aria-label="Resultados">
      {cards.map(card => {
        const product = card.producto;
        const form = inferDosageForm(product);
        return (
          <li key={`${card.farmacia.id}-${product?.id ?? 'farmacia'}`} className="chat-card">
            <div className="chat-card-top">
              {product && (
                <span className="chat-card-visual">
                  <DosageFormIllustration formaFarmaceutica={form} size={36} />
                </span>
              )}
              <div className="chat-card-info">
                {card.etiqueta && <p className="chat-card-label">{card.etiqueta}</p>}
                {product && (
                  <p className="chat-card-product">
                    <strong>{product.nombre}</strong> {product.concentracion} · {product.presentacion}
                    {(product.marca || product.laboratorio) && <> · {[product.marca, product.laboratorio].filter(Boolean).join(' · ')}</>}
                  </p>
                )}
                <p className="chat-card-pharmacy">
                  {card.farmacia.nombre}<span className="chat-card-address"> · {card.farmacia.direccion}</span>
                </p>
              </div>
            </div>

            <p className="chat-card-facts">
              {Array.isArray(card.opcionesVenta) && card.opcionesVenta.length > 0 ? (
                <span className="chat-card-price">{card.opcionesVenta.map(formatSaleOption).join(' · ')}</span>
              ) : (
                card.precioCentavos !== null && <span className="chat-card-price">{soles(card.precioCentavos)}</span>
              )}
              {card.precioUnitarioRefCentavos !== undefined && card.precioUnitarioRefCentavos !== null && (
                <span className="chat-card-unit-ref">{formatUnitRefPrice(card.precioUnitarioRefCentavos)}</span>
              )}
              {card.distanciaKm !== null && <span>a {km(card.distanciaKm)}</span>}
              {card.horarioHoy && <span>{card.horarioHoy}</span>}
            </p>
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

/** Spec 037 (T016): bloque ordenado de respuesta (sello Ficha revisada -> uso habitual -> Acude al médico -> tarjetas). */
function StructuredAnswerBody({ answer, busy, onSend }) {
  const parsed = parseStructuredReply(answer);
  return (
    <>
      {parsed.reviewedSource && (
        <div className="chat-reviewed-badge" aria-label="Sello de ficha revisada">
          <StatusBadge tone="success">Ficha revisada</StatusBadge>
          <span className="chat-reviewed-meta">
            <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
            <span>
              {parsed.reviewedSource.revisadoPor ? `${parsed.reviewedSource.revisadoPor} · ` : ''}
              {parsed.reviewedSource.revisadoEl}
            </span>
          </span>
        </div>
      )}

      {parsed.mainText && (
        <p className="chat-reply-text" style={{ whiteSpace: 'pre-line' }}>{parsed.mainText}</p>
      )}

      {(parsed.medicalAlerts.length > 0 || parsed.showDefaultMedicalAlert) && (
        <aside className="chat-medical-alert" aria-label="Acude al médico">
          <p className="chat-medical-alert-title">
            <AlertTriangle size={15} strokeWidth={2.2} aria-hidden="true" />
            <strong>Acude al médico</strong>
          </p>
          {parsed.medicalAlerts.length > 0 ? (
            parsed.medicalAlerts.map((line, i) => <p key={i}>{line}</p>)
          ) : (
            <p>Consulta al médico o químico farmacéutico si los síntomas persisten, empeoran o tienes dudas sobre tu caso.</p>
          )}
        </aside>
      )}

      {answer.tarjetas?.length > 0 && (
        <div className="chat-cards-section">
          {parsed.reviewedSource && <p className="chat-section-kicker">Opciones más baratas cerca</p>}
          <AssistantCards cards={answer.tarjetas} />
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
  const [answers, setAnswers] = useState([]);
  const [context, setContext] = useState({});
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [screen, setScreen] = useState(() => readSearchContext());
  const hidden = bubbleHiddenOn(path);
  const onSearch = /^\/search/.test(path) && screen.term !== '';

  useEffect(() => subscribeSearchContext(setScreen), []);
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
  function fill(text) {
    setQuery(text);
    const field = fieldRef.current;
    if (field) { field.focus(); setTimeout(() => field.setSelectionRange(text.length, text.length), 0); }
  }
  const quick = item => (item.send ? send(item.send) : fill(item.fill));
  const proposal = onSearch ? { texto: '¿Quieres ver el más barato cerca de ti?', consulta: `${screen.term} más barato cerca` } : null;
  const toggleLabel = `Preguntar a FarmaFind AI${answers.length > 0 ? ` (${answers.length})` : ''}`;

  return (
    <div className="chat-bubble">
      {open && (
        <section id={panelId} className="chat-panel" role="dialog" aria-modal="false" aria-labelledby={`${panelId}-title`}>
          <header className="chat-header">
            <span className="chat-avatar" aria-hidden="true"><MessageSquare size={18} strokeWidth={2} /></span>
            <h2 id={`${panelId}-title`}>FarmaFind AI</h2>
            <button type="button" className="chat-icon" onClick={restart} disabled={busy || answers.length === 0}
              aria-label="Nueva conversación" title="Nueva conversación">
              <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            <button type="button" className="chat-icon chat-minimize" onClick={minimize} aria-label="Minimizar el asistente" title="Minimizar">
              <Minus size={18} strokeWidth={2} aria-hidden="true" />
              <span className="chat-minimize-label">Minimizar</span>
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
                <div className="chat-message chat-assistant">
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
            <label htmlFor={`${panelId}-q`} className="visually-hidden">Tu consulta</label>
            <textarea
              id={`${panelId}-q`}
              ref={fieldRef}
              value={query}
              maxLength="500"
              rows="2"
              required
              placeholder="Escribe tu consulta"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => { if (sendsWithEnter(event)) { event.preventDefault(); void send(); } }}
            />
            <button type="submit" className="chat-send" disabled={busy} aria-label="Enviar">
              <Send size={16} strokeWidth={2} aria-hidden="true" />
              <span>Enviar</span>
            </button>
          </form>
          <p className="chat-note">No da diagnósticos, tratamientos ni dosis: consulta al químico farmacéutico. Emergencias: SAMU 106. Precios y disponibilidad referenciales. Consultas educativas generales pueden redactarse con IA externa sin guardar historial: no ingreses datos personales ni historia clínica. Al recargar, la conversación se borra.</p>
        </section>
      )}

      {!open && (
        <button ref={buttonRef} type="button" className="chat-toggle" aria-expanded="false" aria-controls={panelId} onClick={expand} aria-label={toggleLabel}>
          <MessageSquare size={19} strokeWidth={2} aria-hidden="true" />
          <span className="chat-toggle-label">
            {onSearch && !minimizedBefore && answers.length === 0 ? '¿Quieres ver el más barato cerca de ti?' : toggleLabel}
          </span>
        </button>
      )}
    </div>
  );
}

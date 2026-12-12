import React from 'react';
import { ArrowUpRight, MapPin, MessageSquare, Search, ShieldCheck } from 'lucide-react';
import { OPEN_CHAT_EVENT } from '../assistant/ChatBubble.jsx';
import { HeroIllustration } from '../design/illustrations/BrandIllustrations.jsx';

const openChat = () => window.dispatchEvent(new Event(OPEN_CHAT_EVENT));

const destinations = [
  {
    number: '01',
    icon: Search,
    label: 'Busca con claridad',
    description: 'Consulta medicamentos por caja, blíster o unidad y compara precios referenciales entre farmacias.',
    href: '/search',
    action: 'Explorar búsqueda',
  },
  {
    number: '02',
    icon: MapPin,
    label: 'Encuentra una farmacia',
    description: 'Explora farmacias activas en el mapa y comparte tu ubicación solo si decides hacerlo.',
    href: '/search?vista=mapa',
    action: 'Ver farmacias en el mapa',
  },
  {
    number: '03',
    icon: MessageSquare,
    label: 'Pregunta a FarmaIA',
    description: 'Recibe orientación informativa con fichas revisadas, opciones cercanas y límites clínicos claros.',
    chat: true,
    action: 'Abrir FarmaFind AI',
  },
];

/**
 * Spec 037 (Fase 2 · T011 · D-03 A): portada pública Arctic Cyan limpia,
 * sin textos de demostración ni bloque técnico Bootstrap (conservado en /bootstrap).
 */
export function Home() {
  return (
    <main className="home-page">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-content">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Información farmacéutica a tu alcance
          </p>
          <h1 id="home-title">
            Encuentra información para <em>decidir con claridad.</em>
          </h1>
          <p className="hero-lead">
            Busca medicamentos publicados, compara precios por caja, blíster o unidad y ubica farmacias desde un solo lugar.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href="/search">
              <Search size={18} strokeWidth={2} aria-hidden="true" />
              <span>Buscar medicamentos</span>
              <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" />
            </a>
            <a className="button button-outline" href="/search?vista=mapa">
              <MapPin size={18} strokeWidth={2} aria-hidden="true" />
              <span>Explorar farmacias</span>
            </a>
          </div>
          <p className="hero-note">
            Información pública y referencial. Confirma disponibilidad y precio directamente con la farmacia.
          </p>
        </div>

        <div className="hero-art" aria-hidden="true">
          <HeroIllustration />
          <span className="hero-chip chip-one">Caja, blíster o unidad</span>
          <span className="hero-chip chip-two">Farmacias verificadas</span>
        </div>
      </section>

      <section className="section-width pathways" aria-labelledby="pathways-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Un camino sencillo</p>
            <h2 id="pathways-title">¿Qué necesitas hacer hoy?</h2>
          </div>
          <p>Elige por dónde comenzar. Cada resultado proviene de información pública autorizada por farmacias activas.</p>
        </div>
        <div className="pathway-grid">
          {destinations.map(item => {
            const Icon = item.icon;
            return (
              <article className="pathway-card" key={item.number}>
                <div className="pathway-card-head">
                  <span className="pathway-icon" aria-hidden="true">
                    <Icon size={20} strokeWidth={2} />
                  </span>
                  <span className="pathway-number">{item.number}</span>
                </div>
                <h3>{item.label}</h3>
                <p>{item.description}</p>
                {item.chat ? (
                  <button type="button" className="link-button pathway-action" onClick={openChat}>
                    <span>{item.action}</span>
                    <ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                ) : (
                  <a className="pathway-action" href={item.href}>
                    <span>{item.action}</span>
                    <ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />
                  </a>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="section-width trust-band" aria-labelledby="trust-title">
        <div className="trust-icon" aria-hidden="true">
          <ShieldCheck size={30} strokeWidth={2} />
        </div>
        <div>
          <p className="eyebrow">Información responsable</p>
          <h2 id="trust-title">Transparencia en cada consulta</h2>
          <p>
            Los resultados muestran únicamente datos publicados y autorizados. FarmaFind AI no diagnostica, prescribe ni recomienda dosis.
          </p>
        </div>
        <button type="button" className="button button-light" onClick={openChat}>
          <MessageSquare size={17} strokeWidth={2} aria-hidden="true" />
          <span>Preguntar al asistente</span>
        </button>
      </section>
    </main>
  );
}

import React, { useEffect, useState } from 'react';
import { ArrowRight, MapPin, MessageSquare, Search, Store, CalendarDays } from 'lucide-react';
import { OPEN_CHAT_EVENT } from '../assistant/ChatBubble.jsx';
import { HeroIllustration } from '../design/illustrations/BrandIllustrations.jsx';
import { WhereDialog } from '../search/WhereDialog.jsx';
import { PharmacyExplorer } from '../search/PharmacyExplorer.jsx';
import { createSessionClient } from '../identity/session-client.js';
import { createReservationsClient } from '../reservations/reservations-client.js';

const popular = ['Paracetamol', 'Amoxicilina', 'Ibuprofeno'];
const openChat = () => window.dispatchEvent(new Event(OPEN_CHAT_EVENT));
const searchHref = (text, location) => {
  const params = new URLSearchParams({ auto: '1', q: text });
  if (location) { params.set('lat', String(location.latitude)); params.set('lon', String(location.longitude)); params.set('origen', location.source); if (location.source === 'city') params.set('ciudad', location.label); }
  return `/search?${params}`;
};

export function Home() {
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [session, setSession] = useState(null);
  const [reservation, setReservation] = useState(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const current = await createSessionClient().session();
        if (!active) return;
        setSession(current);
        if (current && !current.restriction) {
          const items = await createReservationsClient().own();
          if (active) setReservation(Array.isArray(items) ? items.find(item => ['PENDIENTE', 'CONFIRMADA'].includes(item.state)) ?? null : null);
        } else setReservation(null);
      } catch { if (active) { setSession(null); setReservation(null); } }
    };
    void load();
    window.addEventListener('farmafind:session-changed', load);
    return () => { active = false; window.removeEventListener('farmafind:session-changed', load); };
  }, []);
  return <main className="home-page public-home">
    <section className="hero" aria-labelledby="home-title">
      <div className="hero-content">
        <p className="eyebrow"><span className="eyebrow-dot" aria-hidden="true" />Información farmacéutica confiable</p>
        <h1 id="home-title">Encuentra, compara y reserva tus <em>medicamentos.</em></h1>
        <p className="hero-lead">Consulta precios referenciales y encuentra farmacias cercanas para reservar y recoger.</p>
        <form className="home-search" action="/search" method="get">
          <input type="hidden" name="auto" value="1" />
          {location && <><input type="hidden" name="lat" value={location.latitude} /><input type="hidden" name="lon" value={location.longitude} /><input type="hidden" name="origen" value={location.source} />{location.source === 'city' && <input type="hidden" name="ciudad" value={location.label} />}</>}
          <label className="visually-hidden" htmlFor="home-query">¿Qué medicamento buscas?</label>
          <Search size={19} aria-hidden="true" /><input id="home-query" name="q" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ej. Paracetamol" required />
          <button type="button" className="home-location" onClick={() => setChoosing(true)}><MapPin size={17} aria-hidden="true" />{location?.label ?? 'Usar mi ubicación'}</button>
          <button className="button button-primary" type="submit">Buscar</button>
        </form>
        <div className="home-popular"><strong>Más buscados:</strong>{popular.map(item => <a href={searchHref(item, location)} key={item}>{item}</a>)}</div>
        <p className="hero-note">Precios y disponibilidad referenciales. Confirma los datos con la farmacia.</p>
      </div>
      <div className="hero-art" aria-hidden="true"><HeroIllustration /><span className="hero-chip chip-one">Caja, blíster o unidad</span><span className="hero-chip chip-two">Farmacias verificadas</span></div>
    </section>
    {choosing && <WhereDialog onCancel={() => setChoosing(false)} onChoose={next => { setLocation(next); setChoosing(false); }} />}
    <nav className="section-width home-quick" aria-label="Accesos rápidos">
      <a href="/search"><Search aria-hidden="true" />Buscar medicamentos<ArrowRight aria-hidden="true" /></a>
      <a href="/search?vista=mapa"><MapPin aria-hidden="true" />Explorar farmacias<ArrowRight aria-hidden="true" /></a>
      <button type="button" onClick={openChat}><MessageSquare aria-hidden="true" />FarmaIA<ArrowRight aria-hidden="true" /></button>
      <a href="/farmacias/solicitar"><Store aria-hidden="true" />Registrar mi farmacia<ArrowRight aria-hidden="true" /></a>
      {session && <a href="/reservations"><CalendarDays aria-hidden="true" />Mis reservas<ArrowRight aria-hidden="true" /></a>}
    </nav>
    <section className="section-width home-steps"><h2>Cómo funciona</h2><div className="home-step-grid">
      <article><strong>01 · Busca</strong><p>Encuentra el medicamento que necesitas.</p></article>
      <article><strong>02 · Compara</strong><p>Revisa precios referenciales y farmacias cercanas.</p></article>
      <article><strong>03 · Reserva y recoge</strong><p>Solicita tu reserva y coordina el recojo con la farmacia.</p></article>
    </div></section>
    <section className="section-width home-nearby"><div className="section-heading"><h2>Farmacias cercanas</h2><a href="/search?vista=mapa">Explorar farmacias</a></div>
      <PharmacyExplorer location={location} onChooseLocation={() => setChoosing(true)} onQuickCity={setLocation} />
    </section>
    {session && <section className="section-width home-activity"><h2>Tus actividades</h2><div className="surface-card">{reservation ? <><strong>{reservation.medication || 'Reserva en curso'}</strong><p>Estado: {reservation.state}</p><a href="/reservations">Ver mis reservas</a></> : <p>No tienes reservas en curso. <a href="/search">Buscar medicamentos</a></p>}</div></section>}
    <section className="section-width trust-band"><div><p className="eyebrow">Para farmacias y boticas</p><h2>Acerca tu farmacia a más personas</h2><p>Registra tu farmacia y comparte información referencial sobre tus productos.</p></div><a className="button button-light" href="/farmacias/solicitar">Registrar mi farmacia</a></section>
  </main>;
}

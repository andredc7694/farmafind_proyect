import React, { useEffect, useState } from 'react';
import { ArrowRight, MapPin, MessageSquare, Search, Store, CalendarDays, Scale, ShoppingBag } from 'lucide-react';
import { OPEN_CHAT_EVENT } from '../assistant/ChatBubble.jsx';
import { HeroIllustration } from '../design/illustrations/BrandIllustrations.jsx';
import { WhereDialog } from '../search/WhereDialog.jsx';
import { PharmacyExplorer } from '../search/PharmacyExplorer.jsx';
import { createSessionClient } from '../identity/session-client.js';
import { createReservationsClient } from '../reservations/reservations-client.js';
import { searchLocation } from '../search/search-location.js';
import { Button } from '../design/Primitives.jsx';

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
  const [locationError, setLocationError] = useState('');
  function useLocation() {
    if (!navigator.geolocation) { setLocationError('Ubicación no disponible. Elige un distrito.'); return; }
    navigator.geolocation.getCurrentPosition(position => { setLocation(searchLocation('gps', { latitude: position.coords.latitude, longitude: position.coords.longitude })); setLocationError(''); }, () => setLocationError('No se pudo obtener tu ubicación. Elige un distrito.'), { enableHighAccuracy: false, maximumAge: 0, timeout: 8000 });
  }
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
    <section className="hero home-hero" aria-labelledby="home-title"><div className="home-hero-inner">
      <div className="hero-content">
        <p className="eyebrow"><span className="eyebrow-dot" aria-hidden="true" />Información farmacéutica confiable</p>
        <h1 id="home-title">Encuentra, compara y reserva <span>tus <em>medicamentos.</em></span></h1>
        <p className="hero-lead">Consulta precios referenciales y encuentra farmacias cercanas para reservar y recoger.</p>
        <form className="home-search" action="/search" method="get">
          <input type="hidden" name="auto" value="1" />
          {location && <><input type="hidden" name="lat" value={location.latitude} /><input type="hidden" name="lon" value={location.longitude} /><input type="hidden" name="origen" value={location.source} />{location.source === 'city' && <input type="hidden" name="ciudad" value={location.label} />}</>}
          <label className="visually-hidden" htmlFor="home-query">¿Qué medicamento buscas?</label>
          <Search size={19} aria-hidden="true" /><input id="home-query" name="q" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ej. Paracetamol" required />
          <Button variant="secondary" className="home-location" onClick={() => setChoosing(true)} icon={MapPin}>{location?.label ?? 'Usar mi ubicación'}</Button>
          <Button type="submit">Buscar</Button>
        </form>
        <div className="home-popular"><strong>Más buscados:</strong>{popular.map(item => <a href={searchHref(item, location)} key={item}>{item}</a>)}</div>
        <p className="hero-note">Precios y disponibilidad referenciales. Confirma los datos con la farmacia.</p>
      </div>
      <div className="hero-art" aria-hidden="true"><HeroIllustration /><div className="home-hero-benefits"><span>Precios referenciales</span><span>Farmacias cercanas</span><span>Reserva y recoge</span></div></div>
    </div></section>
    {choosing && <WhereDialog onCancel={() => setChoosing(false)} onChoose={next => { setLocation(next); setChoosing(false); }} />}
    <nav className="section-width home-quick" aria-label="Accesos rápidos">
      <a href="/search"><span className="home-quick-icon"><Search aria-hidden="true" /></span><span>Buscar medicamentos<small>Compara precios por unidad</small></span><ArrowRight aria-hidden="true" /></a>
      <a href="/search?vista=mapa"><span className="home-quick-icon"><MapPin aria-hidden="true" /></span><span>Explorar farmacias<small>Horarios y cómo llegar</small></span><ArrowRight aria-hidden="true" /></a>
      <button type="button" onClick={openChat}><span className="home-quick-icon"><MessageSquare aria-hidden="true" /></span><span>FarmaIA<small>Fichas revisadas</small></span><ArrowRight aria-hidden="true" /></button>
      <a href="/farmacias/solicitar"><span className="home-quick-icon"><Store aria-hidden="true" /></span><span>Registrar mi farmacia<small>Publica tu inventario</small></span><ArrowRight aria-hidden="true" /></a>
      {session && <a href="/reservations"><span className="home-quick-icon"><CalendarDays aria-hidden="true" /></span>Mis reservas<ArrowRight aria-hidden="true" /></a>}
    </nav>
    <section className="section-width home-steps"><header className="home-section-heading"><p className="eyebrow">En tres pasos</p><h2>Cómo funciona</h2><p>Encuentra y reserva de manera sencilla.</p></header><div className="home-step-grid">
      <article><span className="home-step-icon"><Search aria-hidden="true" /><b className="home-step-number">1</b></span><div><strong>Busca</strong><p>Encuentra el medicamento que necesitas.</p></div></article>
      <article><span className="home-step-icon"><Scale aria-hidden="true" /><b className="home-step-number">2</b></span><div><strong>Compara</strong><p>Revisa precios referenciales y farmacias cercanas.</p></div></article>
      <article><span className="home-step-icon"><ShoppingBag aria-hidden="true" /><b className="home-step-number">3</b></span><div><strong>Reserva y recoge</strong><p>Solicita tu reserva y coordina el recojo con la farmacia.</p></div></article>
    </div></section>
    <section className="section-width home-nearby"><header className="home-section-heading"><p className="eyebrow">Cerca de ti</p><h2>Farmacias cercanas</h2><p>Encuentra farmacias y consulta sus horarios.</p><a href="/search?vista=mapa">Explorar farmacias <ArrowRight size={16} aria-hidden="true" /></a></header>
      {locationError && <p role="alert">{locationError}</p>}
      <PharmacyExplorer location={location} onChooseLocation={() => setChoosing(true)} onQuickCity={setLocation} onUseLocation={useLocation} home />
    </section>
    {session && <section className="section-width home-activity"><h2>Tus actividades</h2><div className="surface-card">{reservation ? <><strong>{reservation.medication || 'Reserva en curso'}</strong><p>Estado: {reservation.state}</p><a href="/reservations">Ver mis reservas</a></> : <p>No tienes reservas en curso. <a href="/search">Buscar medicamentos</a></p>}</div></section>}
    <section className="section-width trust-band home-pharmacy"><div className="home-section-heading"><p className="eyebrow">Para farmacias y boticas</p><h2>Acerca tu farmacia a más personas</h2><p>Registra tu farmacia y comparte información referencial sobre tus productos.</p></div><a className="button button-light" href="/farmacias/solicitar">Registrar mi farmacia</a></section>
  </main>;
}

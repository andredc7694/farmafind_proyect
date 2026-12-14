import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BarChart3, ChevronDown, Filter, List, Map, MapPin, SlidersHorizontal, Store } from 'lucide-react';
import { createPublicSearchClient } from './search-client.js';
import { EmptyState } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { mapOfferPriceComparison } from '../design/charts/chart-mappers.js';
import { DosageFormIllustration } from '../design/illustrations/DosageFormIllustration.jsx';
import { HeroIllustration } from '../design/illustrations/BrandIllustrations.jsx';

const LazyChartCanvas = lazy(() => import('../design/charts/ChartCanvas.jsx').then(mod => ({ default: mod.ChartCanvas })));
import { SuggestBox } from './SuggestBox.jsx';
import { comparableFor, priceGapCents } from './comparable.js';
import { usePublicOpeningHours } from '../geolocation/OpeningHours.jsx';
import { forgetFilters, parseFilters, readRememberedFilters, rememberFilters, serializeFilters } from './filters-state.js';
import { cityLocation, forgetCity, readRememberedCity, rememberCity, searchLocation } from './search-location.js';
import { OfferCard, money } from './OfferCard.jsx';
import { formatSaleOption, formatUnitRefPrice } from '../shared/fractional-format.js';
import { ResultsMap } from './ResultsMap.jsx';
import { PharmacyExplorer } from './PharmacyExplorer.jsx';
import { WhereDialog } from './WhereDialog.jsx';
import { publishSearchContext } from './search-context.js';
import { describeToday } from './today-hours.js';
import { mappablePharmacies } from './ResultsMap.jsx';

const ORDER_LABELS = {
  precio_asc: 'Más barato',
  cercania: 'Más cercano',
  relevancia: 'Relevancia',
  precio_desc: 'Mayor precio',
  disponibilidad: 'Disponibilidad',
};

const NARROW_SCREEN = '(max-width: 760px)';

/** Mismo corte que la hoja de estilos: en celular los filtros locales van antes de la lista. */
function useNarrowScreen() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(NARROW_SCREEN).matches === true);
  useEffect(() => {
    const media = window.matchMedia?.(NARROW_SCREEN);
    if (!media) return undefined;
    const update = () => setNarrow(media.matches);
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);
  return narrow;
}

/** Orden inicial: lo de la URL o lo recordado; si no hay nada, por precio (o cercanía si ya hay ciudad recordada, D-02). */
function initialState() {
  if (typeof window === 'undefined') return { query: '', minimum: '', maximum: '', order: 'precio_asc', remembered: false, location: null, rememberedCity: false, view: 'lista' };
  const params = new URLSearchParams(window.location.search);
  const fromUrl = parseFilters(window.location.search);
  const remembered = readRememberedFilters();
  const lat = params.get('lat'), lon = params.get('lon'), source = params.get('origen');
  const latitude = Number(lat), longitude = Number(lon);
  const transferred = source === 'city' ? cityLocation(params.get('ciudad') ?? '') :
    (['gps', 'map'].includes(source) && lat !== null && lon !== null && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? searchLocation(source, { latitude, longitude }) : null);
  const location = transferred ?? readRememberedCity();
  if (transferred) { for (const key of ['lat', 'lon', 'origen', 'ciudad']) params.delete(key); window.history.replaceState(null, '', `${window.location.pathname}?${params}`); }
  const explicitOrder = params.has('orden')
    ? fromUrl.order
    : remembered && remembered.order !== 'relevancia' ? remembered.order : null;
  const hasUrl = fromUrl.minimum !== '' || fromUrl.maximum !== '';
  const view = params.get('vista') === 'mapa' ? 'mapa' : 'lista';
  return {
    ...fromUrl,
    ...(!hasUrl && remembered ? { minimum: remembered.minimum, maximum: remembered.maximum } : {}),
    order: explicitOrder ?? (location ? 'cercania' : 'precio_asc'),
    remembered: Boolean(remembered),
    location,
    rememberedCity: Boolean(location),
    view,
  };
}

/**
 * F03.1 / Spec 037 (Fase 2 · T013 · Opción A): búsqueda pública Arctic Cyan con esqueletos de carga,
 * tarjetas ilustradas con venta fraccionada, interruptor Lista | Mapa, gráfico G-01 y exploración
 * de farmacias verificadas en el mapa sin escribir medicamento.
 */
export function PublicSearch({ client = createPublicSearchClient(), geoClient, loadLeaflet, getPosition, now }) {
  const start = useMemo(initialState, []);
  const [query, setQuery] = useState(start.query);
  const [minimum, setMinimum] = useState(start.minimum);
  const [maximum, setMaximum] = useState(start.maximum);
  const [order, setOrder] = useState(start.order);
  const [remember, setRemember] = useState(start.remembered);
  const [location, setLocation] = useState(start.location);
  const [cityRemembered, setCityRemembered] = useState(start.rememberedCity);
  const [dialog, setDialog] = useState(null);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [view, setView] = useState(start.view);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedOffers, setSelectedOffers] = useState([]);
  const [formFilter, setFormFilter] = useState('');
  const [priceLow, setPriceLow] = useState(null);
  const [priceHigh, setPriceHigh] = useState(null);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const narrow = useNarrowScreen();
  const hours = usePublicOpeningHours(result?.ofertas?.map(offer => offer.farmacia.id) ?? []);
  const opener = useRef(null);
  const initialSearch = useRef(false);

  useEffect(() => {
    if (!initialSearch.current && start.query.trim() && new URLSearchParams(window.location.search).get('auto') === '1') {
      initialSearch.current = true;
      void runSearch(1, { query: start.query });
    }
  }, []); // La consulta inicial proviene de la URL compartida.

  async function runSearch(page = 1, overrides = {}) {
    const current = { query, minimum, maximum, order, location, ...overrides };
    if (!current.query.trim()) { setMessage('Escribe el nombre comercial o el principio activo.'); return; }
    setStatus('loading'); setMessage('');
    try {
      const data = await client.search({
        q: current.query,
        precioMinCentavos: current.minimum === '' ? '' : Math.round(Number(current.minimum) * 100),
        precioMaxCentavos: current.maximum === '' ? '' : Math.round(Number(current.maximum) * 100),
        orden: current.order,
        latitud: current.location?.latitude,
        longitud: current.location?.longitude,
        pagina: page,
      });
      setResult(data); setSelectedOffers([]); setSelectedId(null); setFormFilter(''); setPriceLow(null); setPriceHigh(null); setOnlyOpen(false); setStatus('ready');
      publishSearchContext({ term: current.query, place: current.location });
      const filters = { query: current.query, minimum: current.minimum, maximum: current.maximum, order: current.order };
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        const text = serializeFilters(filters);
        window.history.replaceState(null, '', text ? `${window.location.pathname}?${text}` : window.location.pathname);
      }
      if (remember) rememberFilters(filters);
    } catch (error) { setResult(null); setMessage(error.message); setStatus('error'); }
  }

  function openDialog(thenOrder) { opener.current = typeof document !== 'undefined' ? document.activeElement : null; setDialog({ thenOrder }); }
  function closeDialog() { setDialog(null); opener.current?.focus?.(); }
  function chooseLocation(next, { remember: keepCity }) {
    const nextOrder = dialog?.thenOrder ?? (order === 'precio_asc' && !location ? 'cercania' : order);
    setLocation(next); setOrder(nextOrder); closeDialog();
    if (next.source === 'city' && keepCity) { rememberCity(next.label); setCityRemembered(true); }
    else if (next.source === 'city' && !keepCity && cityRemembered) { forgetCity(); setCityRemembered(false); }
    if (result || query.trim()) void runSearch(1, { location: next, order: nextOrder });
  }
  function clearLocation() {
    const nextOrder = order === 'cercania' ? 'precio_asc' : order;
    setLocation(null); setOrder(nextOrder); forgetCity(); setCityRemembered(false);
    setMessage('Ubicación quitada. No se guardó en ningún lugar.');
    if (result) void runSearch(1, { location: null, order: nextOrder });
  }
  function chooseOrder(value) {
    if (value === 'cercania' && !location) { openDialog('cercania'); return; }
    setOrder(value);
    if (result) void runSearch(1, { order: value });
  }
  function toggleRemember(checked) { setRemember(checked); if (!checked) forgetFilters(); }
  function selectPharmacy(id) { setSelectedId(id); setView('mapa'); }
  function selectFromMap(id) {
    setSelectedId(id);
    if (typeof document !== 'undefined') document.querySelector(`[data-pharmacy="${CSS.escape ? CSS.escape(id) : id}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }

  const sortedNearest = order === 'cercania';
  const offers = result?.ofertas ?? [];
  const forms = [...new Set(offers.map(offer => offer.medicamento?.formaFarmaceutica).filter(Boolean))];
  const wantedForms = ['tableta', 'jarabe', 'cápsula'];
  const foldForm = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const availableForms = wantedForms.filter(label => forms.some(form => foldForm(form) === foldForm(label)));
  const unitPrices = offers.map(offer => offer.precioUnitarioRefCentavos).filter(value => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  const minPrice = unitPrices.length ? Math.min(...unitPrices) : 0;
  const maxPrice = unitPrices.length ? Math.max(...unitPrices) : 0;
  const hasHours = offers.some(offer => describeToday(hours[offer.farmacia.id], now) !== 'Horario no publicado');
  const visibleOffers = offers.map((offer, index) => ({ offer, index })).filter(({ offer }) => {
    if (formFilter && foldForm(offer.medicamento?.formaFarmaceutica) !== foldForm(formFilter)) return false;
    const price = offer.precioUnitarioRefCentavos;
    if ((priceLow !== null || priceHigh !== null) && (typeof price !== 'number' || !Number.isFinite(price) || price < (priceLow ?? minPrice) || price > (priceHigh ?? maxPrice))) return false;
    if (onlyOpen && !describeToday(hours[offer.farmacia.id], now).startsWith('Abierto')) return false;
    return true;
  });
  const resultsChart = useMemo(() => mapOfferPriceComparison(result?.ofertas ?? []), [result]);
  const comparedOffers = useMemo(
    () => (result ? selectedOffers.map(index => result.ofertas[index]).filter(Boolean) : []),
    [result, selectedOffers],
  );
  const comparedChart = useMemo(() => mapOfferPriceComparison(comparedOffers), [comparedOffers]);

  const localFilters = (availableForms.length > 0 || unitPrices.length > 0 || hasHours) && (
    <details key={narrow ? 'celular' : 'escritorio'} className="surface-card search-local-filters" open={!narrow}><summary><Filter size={18} aria-hidden="true" />Filtros de búsqueda<ChevronDown size={18} aria-hidden="true" /></summary>
      <p>Aplican solo a los resultados mostrados de esta página.</p>
      {availableForms.length > 0 && <fieldset><legend>Presentación</legend><div className="home-popular"><button type="button" aria-pressed={!formFilter} onClick={() => setFormFilter('')}>Todas</button>{availableForms.map(form => <button type="button" key={form} aria-pressed={formFilter === form} onClick={() => setFormFilter(form)}>{form[0].toUpperCase() + form.slice(1)}</button>)}</div></fieldset>}
      {unitPrices.length > 0 && minPrice < maxPrice && <fieldset><legend>Rango de precio por unidad</legend>
        <label>Mínimo: {money(priceLow ?? minPrice)}<input type="range" min={minPrice} max={maxPrice} value={priceLow ?? minPrice} onChange={event => setPriceLow(Math.min(Number(event.target.value), priceHigh ?? maxPrice))} /></label>
        <label>Máximo: {money(priceHigh ?? maxPrice)}<input type="range" min={minPrice} max={maxPrice} value={priceHigh ?? maxPrice} onChange={event => setPriceHigh(Math.max(Number(event.target.value), priceLow ?? minPrice))} /></label>
      </fieldset>}
      {hasHours && <label><input type="checkbox" checked={onlyOpen} onChange={event => setOnlyOpen(event.target.checked)} /> Solo farmacias abiertas</label>}
    </details>
  );
  const filtersAboveList = narrow && view === 'lista';

  return (
    <main className="bootstrap search search-simple" aria-labelledby="search-title">
      <div className="search-intro"><div><p className="eyebrow">FarmaFind</p>
      <h1 id="search-title">Buscar medicamentos</h1>
      <p className="search-subtitle">Compara información referencial por caja, blíster o unidad publicada por farmacias activas.</p>
      </div><div className="search-intro-art" aria-hidden="true"><HeroIllustration /></div></div>

      <form onSubmit={event => { event.preventDefault(); void runSearch(1); }} className="search-form search-hero">
        <div className="search-hero-row">
          <SuggestBox
            id="public-query"
            label="Nombre comercial o principio activo"
            value={query}
            onChange={setQuery}
            required
            suggest={client.suggest ? text => client.suggest(text) : undefined}
          />
          <button type="submit" className="search-submit" disabled={status === 'loading'}>
            {status === 'loading' ? 'Buscando…' : 'Buscar'}
          </button>
        </div>

        <p className="search-location" aria-live="polite">
          <MapPin size={15} strokeWidth={2} aria-hidden="true" />{' '}
          {location ? (
            <>
              Cerca de: <strong>{location.label}</strong> (aproximado) ·{' '}
              <button type="button" className="link-button" onClick={() => openDialog()}>Cambiar</button>
              {' · '}
              <button type="button" className="link-button" onClick={clearLocation}>Quitar</button>
            </>
          ) : (
            <>
              Sin ubicación ·{' '}
              <button type="button" className="link-button" onClick={() => openDialog()}>Elegir</button>
            </>
          )}
        </p>

        <div className="search-toolbar">
          <div role="group" aria-label="Ordenar resultados" className="quick-order">
            {['precio_asc', 'cercania'].map(value => (
              <button type="button" key={value} aria-pressed={order === value} onClick={() => chooseOrder(value)}>
                {ORDER_LABELS[value]}
              </button>
            ))}
          </div>

          <details className="search-filter-panel">
            <summary>
              <SlidersHorizontal size={15} strokeWidth={2} aria-hidden="true" />
              <span>Filtros</span>
            </summary>
            <div className="search-filters">
              <label>Precio mínimo (S/)
                <input type="number" min="0" step="0.01" value={minimum} onChange={event => setMinimum(event.target.value)} />
              </label>
              <label>Precio máximo (S/)
                <input type="number" min="0" step="0.01" value={maximum} onChange={event => setMaximum(event.target.value)} />
              </label>
              <label>Otros órdenes
                <select value={order} onChange={event => chooseOrder(event.target.value)}>
                  {Object.entries(ORDER_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}{value === 'cercania' && !location ? ' (elige dónde buscas)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="remember-filters">
              <input type="checkbox" checked={remember} onChange={event => toggleRemember(event.target.checked)} />
              {' '}Recordar estos filtros de precio y orden en este navegador (no se guarda la búsqueda ni la ubicación)
            </label>
            <button type="submit" disabled={status === 'loading'}>Aplicar filtros</button>
          </details>

          {!result && (
            <div className="search-view-toggle" role="group" aria-label="Vista de resultados">
              <button type="button" aria-pressed={view === 'lista'} onClick={() => setView('lista')}>
                <List size={15} strokeWidth={2} aria-hidden="true" />
                <span>Lista</span>
              </button>
              <button type="button" aria-pressed={view === 'mapa'} onClick={() => setView('mapa')}>
                <Map size={15} strokeWidth={2} aria-hidden="true" />
                <span>Mapa</span>
              </button>
            </div>
          )}
        </div>
      </form>

      {!result && status !== 'loading' && view === 'lista' && <section className="search-welcome" aria-label="Antes de buscar">
        <div className="surface-card"><h2>Más buscados</h2><div className="home-popular">{['Paracetamol', 'Amoxicilina', 'Ibuprofeno'].map(item => <button type="button" key={item} onClick={() => { setQuery(item); void runSearch(1, { query: item }); }}>{item}</button>)}</div></div>
        <aside className="surface-card"><h2>Explorar farmacias</h2><p>Encuentra farmacias publicadas cerca de ti.</p><button type="button" onClick={() => setView('mapa')}>Ver mapa</button><h3>Consejos de búsqueda</h3><p>Busca por nombre comercial o principio activo y compara las presentaciones. Los precios son referenciales.</p></aside>
      </section>}

      {message && <p role="alert">{message}</p>}
      {dialog && (
        <WhereDialog
          onChoose={chooseLocation}
          onCancel={closeDialog}
          rememberedCity={cityRemembered}
          {...(getPosition ? { getPosition } : {})}
          {...(loadLeaflet ? { loadLeaflet } : {})}
        />
      )}

      {!result && status !== 'loading' && view === 'mapa' && (
        <PharmacyExplorer
          location={location}
          onChooseLocation={() => openDialog()}
          onQuickCity={next => setLocation(next)}
          {...(geoClient ? { geoClient } : {})}
          {...(loadLeaflet ? { loadLeaflet } : {})}
          now={now}
        />
      )}

      {status === 'loading' && (
        <section className="search-results" aria-busy="true" aria-label="Buscando medicamentos">
          <div className="offer-grid">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </div>
        </section>
      )}

      {result && status !== 'loading' && (
        <section aria-live="polite" className="search-results">
          <p className="notice">{result.aviso}</p>
          <div className="results-head">
            <p>
              {result.paginacion?.total ?? result.ofertas.length} resultado(s) ·{' '}
              {sortedNearest ? 'más cercanos primero' : `orden: ${ORDER_LABELS[order]?.toLowerCase() ?? order}`}
            </p>
            <div className="search-view-toggle" role="group" aria-label="Vista de resultados">
              <button type="button" aria-pressed={view === 'lista'} onClick={() => setView('lista')}>
                <List size={15} strokeWidth={2} aria-hidden="true" />
                <span>Lista</span>
              </button>
              <button type="button" aria-pressed={view === 'mapa'} onClick={() => setView('mapa')}>
                <Map size={15} strokeWidth={2} aria-hidden="true" />
                <span>Mapa</span>
              </button>
            </div>
          </div>

          {result.coincidencia === 'APROXIMADA' && result.ofertas.length > 0 && (
            <p className="notice match-notice" role="status">
              No encontramos esa presentación exacta; estas son otras disponibles.
            </p>
          )}

          {resultsChart.labels.length >= 2 && (
            <details className="search-price-chart">
              <summary>
                <BarChart3 size={16} strokeWidth={2} aria-hidden="true" />
                <span>Comparar precios de referencia en gráfico ({resultsChart.labels.length})</span>
              </summary>
              <Suspense fallback={<SkeletonCard lines={3} />}>
                <LazyChartCanvas
                  type="bar"
                  horizontal
                  integerAxis={false}
                  title="Precio de referencia por farmacia (S/)"
                  subtitle="Comparación con los resultados visibles de esta página; la opción más económica se resalta en verde jade."
                  labels={resultsChart.labels}
                  datasets={resultsChart.datasets}
                  height={Math.max(170, resultsChart.labels.length * 42)}
                />
              </Suspense>
            </details>
          )}

          {result.ofertas.length === 0 ? (
            result.coincidencia === 'FALTA_NOMBRE' ? (
              <EmptyState title="Falta el nombre del medicamento" illustration="search">
                Escribe también el nombre del medicamento, por ejemplo: paracetamol 500 mg.
              </EmptyState>
            ) : (
              <EmptyState title="Sin ofertas publicadas" illustration="search">
                No encontramos ofertas publicadas para esta consulta. Prueba con otro nombre o revisa los filtros.
              </EmptyState>
            )
          ) : (
            <>
            {filtersAboveList && localFilters}
            <div className={`results-layout view-${view}`}>
              <ul className="offer-grid results-list">
                {visibleOffers.map(({ offer, index }) => (
                  <OfferCard
                    key={`${offer.medicamento.id}-${offer.farmacia.id}-${index}`}
                    offer={offer}
                    days={hours[offer.farmacia.id]}
                    now={now}
                    comparables={comparableFor(offer, result.ofertas)}
                    gapCents={priceGapCents(offer, result.ofertas)}
                    compared={selectedOffers.includes(index)}
                    compareDisabled={!selectedOffers.includes(index) && selectedOffers.length >= 3}
                    onCompare={() => setSelectedOffers(current => (current.includes(index) ? current.filter(value => value !== index) : [...current, index]))}
                    selected={selectedId === offer.farmacia.id}
                    onSelect={selectPharmacy}
                    showMapButton
                  />
                ))}
                {visibleOffers.length === 0 && <li>No hay resultados de esta página que coincidan con los filtros.</li>}
              </ul>
              <div className="results-map-column">
                  <div className="surface-card search-map-intro search-map-compact"><Store aria-hidden="true" /><div><h2>Explorar farmacias</h2><p>Horarios y cómo llegar.</p></div><button type="button" aria-label="Explorar mapa" onClick={() => setView('mapa')}><ArrowRight aria-hidden="true" /></button></div>
                  <ResultsMap
                    offers={visibleOffers.map(item => item.offer)}
                    hours={hours}
                    selectedId={selectedId}
                    onSelect={selectFromMap}
                    now={now}
                    userPoint={location}
                    {...(loadLeaflet ? { loadLeaflet } : {})}
                  />
                  {mappablePharmacies(visibleOffers.map(item => item.offer)).length > 0 && <p className="search-map-footer">{mappablePharmacies(visibleOffers.map(item => item.offer)).length} farmacias en los resultados · <button type="button" className="link-button" onClick={() => setView('mapa')}>Ver mapa</button></p>}
                  {!filtersAboveList && localFilters}
                  <aside className="surface-card search-map-intro"><h3>Consejos de búsqueda</h3><p>Compara presentación y precio por unidad. La disponibilidad es referencial.</p></aside>
                </div>
            </div>
            </>
          )}

          {result.ofertas.length > 0 && <p className="search-reference-warning">Información referencial. Confirma precio y disponibilidad con la farmacia. “c/u” divide el precio para comparar; pagas el de la opción que eliges.</p>}

          {comparedOffers.length > 1 && (
            <section aria-label="Comparación de ofertas" className="comparison-panel">
              <h2>Comparación de ofertas</h2>
              <p>Precios y disponibilidad referenciales publicados; confirma los datos con la farmacia.</p>
              {comparedChart.labels.length >= 2 && (
                <Suspense fallback={<SkeletonCard lines={3} />}>
                  <LazyChartCanvas
                    type="bar"
                    horizontal
                    integerAxis={false}
                    title="Comparador de precio por unidad (referencia)"
                    labels={comparedChart.labels}
                    datasets={comparedChart.datasets}
                    height={Math.max(150, comparedChart.labels.length * 46)}
                  />
                </Suspense>
              )}
              <div className="comparison-list">
                {comparedOffers.map((offer, idx) => {
                  const opts = Array.isArray(offer.opcionesVenta) && offer.opcionesVenta.length > 0 ? offer.opcionesVenta : null;
                  return (
                    <article className="surface-card comparison-card" key={`${offer.medicamento.id}-${offer.farmacia.id}-${idx}`}>
                      <div className="comparison-card-head">
                        <DosageFormIllustration formaFarmaceutica={offer.medicamento.formaFarmaceutica} size={38} />
                        <div>
                          <h3>{offer.medicamento.nombreComercial}</h3>
                          <p>{offer.farmacia.nombre}</p>
                        </div>
                      </div>
                      {opts ? (
                        <ul className="offer-options-list">
                          {opts.map(o => <li key={o.nivel} className="offer-option-item">{formatSaleOption(o)}</li>)}
                        </ul>
                      ) : (
                        <strong>{money(offer.precioReferencialCentavos)}</strong>
                      )}
                      {offer.precioUnitarioRefCentavos !== undefined && offer.precioUnitarioRefCentavos !== null && (
                        <p className="offer-unit-ref"><small>{formatUnitRefPrice(offer.precioUnitarioRefCentavos)}</small></p>
                      )}
                      <p className="offer-meta">Revisado {new Date(offer.ultimaRevision).toLocaleString('es-PE')}</p>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {result.paginacion && (
            <nav className="result-pagination" aria-label="Páginas de resultados">
              <button type="button" disabled={status === 'loading' || result.paginacion.pagina <= 1} onClick={() => void runSearch(result.paginacion.pagina - 1)}>
                Anterior
              </button>
              <span>Página {result.paginacion.pagina} de {Math.max(1, result.paginacion.totalPaginas)}</span>
              <button type="button" disabled={status === 'loading' || result.paginacion.pagina >= result.paginacion.totalPaginas} onClick={() => void runSearch(result.paginacion.pagina + 1)}>
                Siguiente
              </button>
            </nav>
          )}
        </section>
      )}
    </main>
  );
}

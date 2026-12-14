import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';

let registered = false;
function ensureRegistered() {
  if (registered) return;
  Chart.register(
    BarController,
    DoughnutController,
    ArcElement,
    BarElement,
    CategoryScale,
    LinearScale,
    Tooltip,
    Legend,
  );
  registered = true;
}

const TOKEN_DEFAULTS = {
  ink: '#0f1f33',
  muted: '#475c73',
  line: '#d6e3f0',
  surface: '#ffffff',
  primary: '#0369a1',
  cyan: '#38bdf8',
  jade: '#1f8c75',
  amber: '#eda530',
  danger: '#b42318',
  neutral: '#6a829c',
};

export function readChartTheme(root = typeof document === 'undefined' ? null : document.documentElement) {
  if (!root || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return TOKEN_DEFAULTS;
  }
  const styles = window.getComputedStyle(root);
  const pick = (name, fallback) => styles.getPropertyValue(`--${name}`).trim() || fallback;
  return {
    ink: pick('ink', TOKEN_DEFAULTS.ink),
    muted: pick('ink-muted', TOKEN_DEFAULTS.muted),
    line: pick('line', TOKEN_DEFAULTS.line),
    surface: pick('surface-elevated', TOKEN_DEFAULTS.surface),
    primary: pick('primary', TOKEN_DEFAULTS.primary),
    cyan: pick('cyan', TOKEN_DEFAULTS.cyan),
    jade: pick('jade', TOKEN_DEFAULTS.jade),
    amber: pick('amber', TOKEN_DEFAULTS.amber),
    danger: pick('danger', TOKEN_DEFAULTS.danger),
    neutral: pick('neutral-ink', TOKEN_DEFAULTS.neutral),
  };
}

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
}

function resolveColor(colorKey, theme) {
  if (!colorKey) return theme.primary;
  if (colorKey in theme) return theme[colorKey];
  return colorKey;
}

/**
 * Spec 037 (D-01 A): wrapper propio React 19 sobre Chart.js v4 con tree-shaking modular.
 * - Lee los tokens CSS del tema activo y se actualiza automáticamente al cambiar tema.
 * - Desactiva animaciones cuando `prefers-reduced-motion: reduce` está activo.
 * - Incluye tabla `visually-hidden` accesible para lectores de pantalla y respaldo seguro en `jsdom`.
 */
export function ChartCanvas({
  type = 'bar',
  title,
  subtitle = '',
  labels = [],
  datasets = [],
  horizontal = false,
  stacked = false,
  integerAxis = true,
  height = 220,
  centerLabel = null,
  valueFormatter = value => String(value),
  emptyText = 'Sin datos suficientes para graficar.',
  className = '',
}) {
  const titleId = useId();
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const centerRef = useRef(null);
  const [themeRevision, setThemeRevision] = useState(0);

  const hasData = labels.length > 0 && datasets.some(ds => (ds.data ?? []).some(v => Number(v) > 0));

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    const bump = () => setThemeRevision(v => v + 1);
    const observer = new MutationObserver(bump);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', bump);
    return () => {
      observer.disconnect();
      mq?.removeEventListener?.('change', bump);
    };
  }, []);

  const configSignature = useMemo(
    () => JSON.stringify({ type, labels, datasets, horizontal, stacked, integerAxis, themeRevision }),
    [type, labels, datasets, horizontal, stacked, integerAxis, themeRevision],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasData) return undefined;
    let ctx = null;
    try { ctx = canvas.getContext?.('2d') ?? null; } catch { ctx = null; }
    if (!ctx) return undefined;

    ensureRegistered();
    const theme = readChartTheme();
    const reduced = prefersReducedMotion();

    const themedDatasets = datasets.map(ds => {
      const bg = Array.isArray(ds.colors)
        ? ds.colors.map(key => resolveColor(key, theme))
        : resolveColor(ds.color ?? 'primary', theme);
      return {
        label: ds.label ?? title,
        data: ds.data ?? [],
        backgroundColor: bg,
        borderColor: type === 'doughnut' ? theme.surface : bg,
        borderWidth: type === 'doughnut' ? 2 : 0,
        borderRadius: type === 'bar' ? 6 : 0,
        maxBarThickness: type === 'bar' ? 28 : undefined,
      };
    });

    const isDoughnut = type === 'doughnut';
    // El total del anillo se centra en el área dibujada: la leyenda puede ocupar una o varias líneas.
    const centerPlugin = {
      id: 'ffCenterLabel',
      afterLayout: instance => {
        const node = centerRef.current;
        if (!node || !instance.chartArea) return;
        node.style.top = `${instance.chartArea.top}px`;
        node.style.bottom = `${instance.height - instance.chartArea.bottom}px`;
      },
    };
    const chart = new Chart(ctx, {
      type,
      plugins: isDoughnut ? [centerPlugin] : [],
      data: { labels, datasets: themedDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: !isDoughnut && horizontal ? 'y' : 'x',
        cutout: isDoughnut ? '68%' : undefined,
        animation: reduced ? false : { duration: 480, easing: 'easeOutQuart' },
        plugins: {
          legend: {
            display: isDoughnut || datasets.length > 1,
            position: 'bottom',
            labels: {
              color: theme.ink,
              boxWidth: 12,
              boxHeight: 12,
              padding: 14,
              font: { family: "'Inter Variable', Inter, system-ui, sans-serif", size: 14, weight: 600 },
            },
          },
          tooltip: {
            backgroundColor: theme.surface,
            titleColor: theme.ink,
            bodyColor: theme.muted,
            borderColor: theme.line,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label: context => {
                const raw = typeof context.raw === 'number' ? context.raw : Number(context.raw ?? 0);
                const prefix = context.dataset?.label ? `${context.dataset.label}: ` : '';
                return `${prefix}${valueFormatter(raw)}`;
              },
            },
          },
        },
        scales: isDoughnut ? undefined : {
          x: {
            stacked,
            beginAtZero: true,
            grid: { color: horizontal ? theme.line : 'transparent' },
            ticks: { color: theme.muted, font: { size: 14 }, ...(integerAxis && horizontal ? { precision: 0 } : {}) },
            border: { display: false },
          },
          y: {
            stacked,
            beginAtZero: true,
            grid: { color: horizontal ? 'transparent' : theme.line },
            ticks: { color: theme.ink, font: { size: 14, weight: 600 }, ...(integerAxis && !horizontal ? { precision: 0 } : {}) },
            border: { display: false },
          },
        },
      },
    });
    chartRef.current = chart;
    return () => {
      chart.destroy();
      chartRef.current = null;
    };
  }, [configSignature, hasData, title]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <figure className={`surface-card ff-chart-card ${className}`.trim()} aria-labelledby={titleId}>
      <figcaption className="ff-chart-card__head">
        <strong id={titleId} className="ff-chart-card__title">{title}</strong>
        {subtitle && <span className="ff-chart-card__subtitle">{subtitle}</span>}
      </figcaption>
      {!hasData ? (
        <p className="ff-chart-card__empty" role="status">{emptyText}</p>
      ) : (
        <>
          <div className="ff-chart-card__stage" style={{ height: `${height}px` }}>
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={`${title}: ${labels.map((lbl, i) => `${lbl} ${datasets.map(ds => valueFormatter(ds.data?.[i] ?? 0)).join('/')}`).join(', ')}`}
            />
            {type === 'doughnut' && centerLabel && (
              <div ref={centerRef} className="ff-chart-card__center" aria-hidden="true">
                <strong>{centerLabel.value}</strong>
                {centerLabel.label && <span>{centerLabel.label}</span>}
              </div>
            )}
          </div>
          <table className="visually-hidden">
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">Categoría</th>
                {datasets.map((ds, idx) => <th key={idx} scope="col">{ds.label ?? 'Valor'}</th>)}
              </tr>
            </thead>
            <tbody>
              {labels.map((lbl, rowIdx) => (
                <tr key={`${lbl}-${rowIdx}`}>
                  <th scope="row">{lbl}</th>
                  {datasets.map((ds, dsIdx) => (
                    <td key={dsIdx}>{valueFormatter(ds.data?.[rowIdx] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </figure>
  );
}

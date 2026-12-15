/**
 * Puertos opcionales para las E2E aisladas (spec 037). Sin variables E2E_* no cambia nada.
 *
 * El backend solo admite en su entrada local URLs nominales en 127.0.0.1:55431. Cuando E2E_PG_PORT apunta a un
 * PostgreSQL desechable propio, la configuración conserva el puerto nominal (`guardUrl`) y toda conexión real se
 * desvía al puerto propio (`realUrl`, usado en cada Client/Pool). El backend sigue comprobando la marca TEST de la base.
 */
export const pgPort = process.env.E2E_PG_PORT ?? '55431';
if (!/^\d{4,5}$/.test(pgPort)) throw new Error('E2E_PG_PORT no es un puerto válido');

const withPort = (value, port) => { const url = new URL(value); url.port = port; return url.toString(); };
export const guardUrl = value => withPort(value, '55431');
export const realUrl = value => withPort(value, pgPort);

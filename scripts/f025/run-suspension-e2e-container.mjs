/** F025-RF23 TEST-only: puente Playwright Linux -> loopback Windows 3001/5174. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, connect } from 'node:net';
import { resolve } from 'node:path';

assert.equal(process.platform, 'linux', 'F025-RF23: ejecutar solo dentro de Linux compatible');
assert.equal(process.env.F025_SUSP_E2E_CONTAINER, '1', 'F025-RF23: contenedor explícito requerido');

const servers = [];
async function bridge(port, hostPort = port) {
  const server = createServer(browser => {
    const host = connect({ host: 'host.docker.internal', port: hostPort });
    browser.on('error', () => host.destroy());
    host.on('error', () => browser.destroy());
    browser.pipe(host);
    host.pipe(browser);
  });
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', ok);
  });
  servers.push(server);
}

try {
  const hostWebPort = Number(process.env.E2E_HOST_WEB_PORT ?? '5174');
  await bridge(5174, hostWebPort);
  // La API se usa a través del proxy de la web; el puente directo solo se mantiene en el modo por defecto.
  if (hostWebPort === 5174) await bridge(3001);
  const child = spawn(
    process.execPath,
    [
      resolve('node_modules/@playwright/test/cli.js'),
      'test',
      'frontend/tests/pharmacies/f025-suspension.spec.js',
      '--output=/tmp/f025-susp-playwright-results',
    ],
    {
      cwd: '/work',
      env: { ...process.env, E2E_BASE_URL: 'http://127.0.0.1:5174' },
      stdio: 'inherit',
    }
  );
  process.exitCode = await new Promise((ok, fail) => {
    child.once('error', fail);
    child.once('exit', code => ok(code ?? 1));
  });
} finally {
  await Promise.all(servers.map(server => new Promise(close => server.close(close))));
}

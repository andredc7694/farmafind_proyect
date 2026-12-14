/** E2E spec 037, solo dentro del contenedor Playwright: puente de la web del host y ejecución de un spec. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, connect } from 'node:net';

assert.equal(process.platform, 'linux');
assert.equal(process.env.E2E_037_CONTAINER, '1');
const containerPort = Number(process.env.E2E_CONTAINER_WEB_PORT);
const hostPort = Number(process.env.E2E_HOST_WEB_PORT);
const server = createServer(browser => {
  const host = connect({ host: 'host.docker.internal', port: hostPort });
  browser.on('error', () => host.destroy());
  host.on('error', () => browser.destroy());
  browser.pipe(host); host.pipe(browser);
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(containerPort, '127.0.0.1', resolve); });
try {
  const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', process.env.E2E_SPEC,
    '--config=scripts/037/playwright.e2e.config.mjs', '--output=/results', '--workers=1', '--reporter=list',
    ...(process.env.E2E_GREP ? ['--grep', process.env.E2E_GREP] : [])], { cwd: '/work', env: process.env, stdio: 'inherit' });
  process.exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => resolve(code ?? 1)); });
} finally {
  server.closeAllConnections?.();
  server.close();
  setTimeout(() => process.exit(process.exitCode), 500).unref();
}

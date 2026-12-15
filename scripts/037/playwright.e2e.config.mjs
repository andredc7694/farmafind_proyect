/** Solo para `scripts/037/run-e2e.mjs`: el config raíz no incluye `frontend/e2e`. Mismos tiempos que el config raíz. */
export default { testDir: '../../frontend', testMatch: ['e2e/**/*.spec.js', 'tests/**/*.spec.js'], workers: 1, retries: 0, timeout: 60000, expect: { timeout: 10000 } };

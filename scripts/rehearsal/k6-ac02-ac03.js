import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const ok200 = new Counter('rehearsal_200');
const limited429 = new Counter('rehearsal_429');
const upstream1 = new Counter('rehearsal_upstream_3101');
const upstream2 = new Counter('rehearsal_upstream_3102');

export const options = {
  scenarios: {
    burst: {
      executor: 'shared-iterations',
      vus: 4,
      iterations: 80,
      maxDuration: '30s',
    },
  },
};

export default function () {
  const baseUrl = __ENV.BASE_URL || 'http://host.docker.internal:3100';
  const res = http.get(`${baseUrl}/api/v1/busquedas?q=paracetamol`, {
    headers: { Origin: 'https://rehearsal.farmafind.example' },
  });
  check(res, {
    'status es 200 o 429': r => r.status === 200 || r.status === 429,
  });
  if (res.status === 200) ok200.add(1);
  if (res.status === 429) limited429.add(1);
  const up = String(res.headers['X-Rehearsal-Upstream'] || '');
  if (up.includes(':3101')) upstream1.add(1);
  if (up.includes(':3102')) upstream2.add(1);
}

export function handleSummary(data) {
  const summary = {
    totalRequests: data.metrics.http_reqs?.values?.count ?? 0,
    ok200: data.metrics.rehearsal_200?.values?.count ?? 0,
    limited429: data.metrics.rehearsal_429?.values?.count ?? 0,
    upstream3101: data.metrics.rehearsal_upstream_3101?.values?.count ?? 0,
    upstream3102: data.metrics.rehearsal_upstream_3102?.values?.count ?? 0,
    p95Ms: Math.round((data.metrics.http_req_duration?.values?.['p(95)'] ?? 0) * 100) / 100,
  };
  return {
    stdout: `K6_REHEARSAL_SUMMARY=${JSON.stringify(summary)}\n`,
  };
}

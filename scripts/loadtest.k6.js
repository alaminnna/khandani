import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '20s', target: 50 },
    { duration: '30s', target: 100 },
    { duration: '20s', target: 200 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300'],
  },
};

const BASE = __ENV.API_BASE || 'https://khandani.onrender.com/api/v1';

export default function () {
  const res = http.batch([
    ['GET', `${BASE}/settings/public`],
    ['GET', `${BASE}/products`],
    ['GET', `${BASE}/categories`],
    ['GET', `${BASE}/hero-slides`],
  ]);
  for (const r of res) {
    check(r, { 'status is 200': (resp) => resp.status === 200 });
  }
  sleep(0.5);
}

// Zero-dependency concurrent load test for Khandani Food API (50 / 100 / 200 concurrent)
// Usage: node scripts/loadtest-api.mjs [concurrency=50] [total=100] [url=https://khandani.onrender.com/api/v1/products]

const concurrency = Number(process.argv[2] || 50);
const total = Number(process.argv[3] || 100);
const url = process.argv[4] || 'https://khandani.onrender.com/api/v1/products';

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx]);
}

async function run() {
  const latencies = [];
  let errors = 0;
  let launched = 0;
  const t0 = performance.now();

  async function worker() {
    while (launched < total) {
      launched++;
      const s = performance.now();
      try {
        const res = await fetch(url);
        if (!res.ok) errors++;
        await res.arrayBuffer();
      } catch {
        errors++;
      } finally {
        latencies.push(performance.now() - s);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
  const elapsedSec = (performance.now() - t0) / 1000;
  latencies.sort((a, b) => a - b);

  console.log(JSON.stringify({
    url,
    concurrency,
    total,
    errors,
    rps: Number((total / elapsedSec).toFixed(1)),
    p50_ms: pct(latencies, 50),
    p95_ms: pct(latencies, 95),
    p99_ms: pct(latencies, 99),
    min_ms: Math.round(latencies[0] || 0),
    max_ms: Math.round(latencies[latencies.length - 1] || 0),
  }, null, 2));
}

run();

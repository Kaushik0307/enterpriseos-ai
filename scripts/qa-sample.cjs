const { performance } = require('node:perf_hooks');
const cds = require('@sap/cds');
const start = require('../server');

async function measure() {
  if (process.env.ENTERPRISEOS_TEST_POSTGRES !== '1') {
    throw new Error('Run the sample only with a disposable acceptance database.');
  }
  const entered = performance.now();
  const server = await start({ port: 0, in_memory: false });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const health = await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) });
    if (!health.ok) throw new Error('CAP health check failed');
    await health.json();
    const startupMs = performance.now() - entered;
    const headers = { Authorization: 'Basic ' + Buffer.from('demo.auditor:workbench-demo').toString('base64') };
    const rows = [];
    async function inspect() {
      const began = performance.now();
      const response = await fetch(`${base}/odata/v4/procurement/Requisitions/$count`, {
        headers, signal: AbortSignal.timeout(5000),
      });
      const body = await response.text();
      return { ms: performance.now() - began, ok: response.ok, count: Number(body) };
    }
    for (let request = 0; request < 8; request++) {
      if (!(await inspect()).ok) throw new Error('Warm-up request failed');
    }
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let request = 0; request < 12; request++) rows.push(await inspect());
    }));
    const times = rows.map(row => row.ms).sort((left, right) => left - right);
    const percentile = p => Math.round(times[Math.ceil(p * times.length) - 1] * 100) / 100;
    const result = {
      endpoint: 'Authenticated Requisitions/$count', sampleSize: rows.length, warmup: 8, concurrency: 4,
      requisitionsInOrganization: rows[0].count, errors: rows.filter(row => !row.ok).length,
      p50Ms: percentile(.5), p95Ms: percentile(.95), maxMs: percentile(1),
      startupToHealthMs: Math.round(startupMs),
    };
    console.log('QA_SAMPLE ' + JSON.stringify(result));
    if (result.errors) process.exitCode = 1;
  } finally {
    await new Promise(resolve => server.close(resolve));
    await cds.db.disconnect();
  }
}

measure().catch(error => { console.error(error.message); process.exitCode = 1; });

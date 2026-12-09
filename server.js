const path = require('node:path');
const { mkdtempSync, rmSync, rmdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const cds = require('@sap/cds');
const express = require('express');
const { assertHostedIdentity } = require('./srv/hosted-identity.cjs');
const previewApps = new WeakSet();
const workspaceApps = new WeakMap();
async function startSyntheticDatabase(app, options, auth) {
  const directory = mkdtempSync(path.join(tmpdir(), 'enterpriseos-synthetic-'));
  const filename = path.join(directory, 'workspace.sqlite');
  cds.env.requires.db = { kind: 'sqlite', impl: '@cap-js/sqlite', credentials: { url: filename } };
  cds.env.requires.auth = auth;
  function removeDatabase() {
    for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(filename + suffix, { force: true });
    rmdirSync(directory);
  }
  async function dispose() {
    await cds.db?.disconnect();
    removeDatabase();
  }
  try {
    cds.once('served', () => require('./scripts/preview-fixtures.cjs')(cds.db, { indianWorkspace: true }));
    const server = await cds.server({ ...options, app, in_memory: true, cors: false, static: false, index: false });
    server.once('close', () => {
      dispose().catch(error => cds.log('workspace').warn('Temporary workspace cleanup failed', { code: error.code }));
    });
    return server;
  } catch (error) {
    await dispose();
    throw error;
  }
}

cds.on('bootstrap', app => {
  app.disable('x-powered-by');
  const publicPreview = previewApps.has(app);
  const accounts = workspaceApps.get(app);
  const localIdentity = cds.env.requires.auth.kind === 'mocked';
  const loopbacks = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

  app.use((request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('X-Frame-Options', 'DENY');
    response.set('Referrer-Policy', 'no-referrer');
    if (publicPreview && !['GET', 'HEAD'].includes(request.method)) {
      return response.set('Allow', 'GET, HEAD').status(405).json({ error: { message: 'The portfolio preview is read-only.' } });
    }
    if ((localIdentity || accounts) && (!loopbacks.has(request.socket.remoteAddress) || !localHost.test(request.headers.host ?? ''))) {
      return response.status(403).json({ error: { message: 'The demo is available only on this computer.' } });
    }
    if (request.path.startsWith('/odata/')) {
      response.set('Cache-Control', 'no-store');
      const origin = request.get('Origin');
      const allowedOrigin = process.env.ENTERPRISEOS_PUBLIC_ORIGIN;
      const sameOrigin = allowedOrigin
        ? origin === allowedOrigin
        : origin === `http://${request.headers.host}` || origin === `https://${request.headers.host}`;
      if ((accounts || origin) && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !sameOrigin) {
        return response.status(403).json({ error: { message: 'Cross-origin actions are not permitted.' } });
      }
    }
    next();
  });

  if (accounts) require('./srv/local-session.cjs').mountSessions(app, accounts);

  app.get('/workbench/config', (_request, response) => {
    response.set('Cache-Control', 'no-store').json({
      localDemo: localIdentity, revisionWorkflow: true, partialInvoicing: true, procurementAnalytics: true,
      notificationCenter: !!accounts || (!publicPreview && process.env.ENTERPRISEOS_NOTIFICATION_WORKER === '1'),
      publicPreview, signInRequired: !!accounts,
    });
  });
  app.get('/workbench/assets/anime.esm.min.js', (_request, response) => {
    response.sendFile(path.join(__dirname, 'node_modules', 'animejs', 'dist', 'bundles', 'anime.esm.min.js'));
  });
  app.use('/workbench', (_request, response, next) => {
    response.set('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    next();
  }, express.static(path.join(__dirname, 'app', 'workbench')));
  if (!publicPreview) app.use('/fiori', express.static(path.join(__dirname, 'app', 'fiori')));
  app.get('/', (_request, response) => response.redirect('/workbench/'));
});

module.exports = options => {
  assertHostedIdentity(cds.env.requires.auth);
  const starting = cds.server({ ...options, cors: false });
  if (process.env.ENTERPRISEOS_NOTIFICATION_WORKER !== '1') return starting;
  return starting.then(server => {
    const { startNotificationWorker } = require('./dist/srv/notifications');
    server.once('close', startNotificationWorker(cds.db));
    return server;
  });
};

module.exports.publicPreview = async options => {
  const app = express();
  previewApps.add(app);
  return startSyntheticDatabase(app, options, { kind: 'public-preview', impl: 'srv/public-preview-auth.cjs' });
};

module.exports.signedInWorkspace = async (accounts, options) => {
  if (process.env.NODE_ENV === 'production' || (process.env.CDS_ENV ?? '').split(/[\s,]+/).includes('production')) {
    throw new Error('The local account workspace must run on loopback in a development profile.');
  }
  const app = express();
  const listen = app.listen.bind(app);
  app.listen = port => listen(port, '127.0.0.1');
  workspaceApps.set(app, accounts);
  const server = await startSyntheticDatabase(app, options, { kind: 'local-session', impl: 'srv/local-session-auth.cjs' });
  const { startNotificationWorker } = require('./dist/srv/notifications');
  server.once('close', startNotificationWorker(cds.db));
  return server;
};

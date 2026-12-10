const path = require('node:path');
const { closeSync, existsSync, mkdtempSync, openSync, rmSync, rmdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const cds = require('@sap/cds');
const express = require('express');
const { assertHostedIdentity } = require('./srv/hosted-identity.cjs');
const previewApps = new WeakSet();
const practiceApps = new WeakSet();
const workspaceApps = new WeakMap();
const persistentApps = new WeakMap();
async function startSyntheticDatabase(app, options, auth) {
  const { databaseFile, ...serverOptions } = options ?? {};
  const directory = databaseFile ? null : mkdtempSync(path.join(tmpdir(), 'enterpriseos-synthetic-'));
  const filename = databaseFile ?? path.join(directory, 'workspace.sqlite');
  const readyFile = databaseFile ? databaseFile + '.ready' : null;
  const initialize = !databaseFile || !existsSync(databaseFile);
  if (databaseFile) {
    if (initialize) closeSync(openSync(databaseFile, 'wx', 0o600));
    else if (!existsSync(readyFile)) throw new Error('The saved demo database has no completed initialization marker.');
  }
  cds.env.requires.db = { kind: 'sqlite', impl: '@cap-js/sqlite', credentials: { url: filename } };
  cds.env.requires.auth = auth;
  function removeDatabase() {
    if (!directory) return;
    for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(filename + suffix, { force: true });
    rmdirSync(directory);
  }
  async function dispose() {
    await cds.db?.disconnect();
    removeDatabase();
  }
  try {
    if (initialize) cds.once('served', async ({ ProcurementService }) => {
      await require('./scripts/preview-fixtures.cjs')(cds.db, { indianWorkspace: true });
      await require('./scripts/demo-scenarios.cjs').seed(ProcurementService, cds.db);
      if (readyFile) writeFileSync(readyFile, '1\n', { flag: 'wx', mode: 0o600 });
    });
    const server = await cds.server({ ...serverOptions, app, in_memory: initialize, cors: false, static: false, index: false });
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
  const practice = practiceApps.has(app) && require('./srv/practice-session.cjs');
  const accounts = workspaceApps.get(app);
  const durable = persistentApps.get(app);
  const localIdentity = cds.env.requires.auth.kind === 'mocked';
  const loopbacks = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

  app.use((request, response, next) => {
    if (practice) practice.captureCookie(request);
    if (durable) require('./srv/persistent-session.cjs').capture(request);
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('X-Frame-Options', 'DENY');
    response.set('Referrer-Policy', 'no-referrer');
    const safe = request.method === 'GET' || request.method === 'HEAD';
    const practicePath = /^\/workbench\/auth\/practice(?:-role)?$/.test(request.path);
    if (publicPreview && !safe && !(practice && (practicePath || practice.permitWrite(request)))) {
      return response.set('Allow', 'GET, HEAD').status(405).json({ error: { message: 'The portfolio preview is read-only.' } });
    }
    if ((localIdentity || accounts) && (!loopbacks.has(request.socket.remoteAddress) || !localHost.test(request.headers.host ?? ''))) {
      return response.status(403).json({ error: { message: 'The demo is available only on this computer.' } });
    }
    if (request.path.startsWith('/odata/')) {
      response.set('Cache-Control', 'no-store');
      const origin = request.get('Origin');
      const allowedOrigin = durable?.origin || process.env.ENTERPRISEOS_PUBLIC_ORIGIN || (practice && process.env.RENDER_EXTERNAL_URL);
      const sameOrigin = allowedOrigin
        ? origin === allowedOrigin
        : origin === `http://${request.headers.host}` || origin === `https://${request.headers.host}`;
      if ((accounts || durable || origin) && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !sameOrigin) {
        return response.status(403).json({ error: { message: 'Cross-origin actions are not permitted.' } });
      }
    }
    next();
  });

  if (accounts) require('./srv/local-session.cjs').mountSessions(app, accounts);
  if (durable) require('./srv/persistent-session.cjs').mount(app, durable);
  if (practice) practice.mount(app);

  app.get('/workbench/config', async (request, response) => {
    const providers = await durable?.provider.enabledProviders?.();
    response.set('Cache-Control', 'no-store').json({
      localDemo: localIdentity, revisionWorkflow: true, partialInvoicing: true, procurementAnalytics: true,
      notificationCenter: !!(accounts || durable) || !!(practice && practice.current(request)) || (!publicPreview && process.env.ENTERPRISEOS_NOTIFICATION_WORKER === '1'),
      publicPreview, practiceEnabled: !!practice, practiceRole: practice ? practice.current(request)?.role ?? null : null,
      signInRequired: !!(accounts || durable), managedAccounts: !!durable,
      emailCodeAccess: !!durable?.emailCodeAccess && (!providers || providers.email === true),
      githubAccess: !!durable?.githubAccess && (!providers || providers.github === true),
      googleAccess: !!durable?.googleAccess && (!providers || providers.google === true),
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
  const { practice, ...serverOptions } = options ?? {};
  if (practice) practiceApps.add(app);
  const server = await startSyntheticDatabase(app, serverOptions, { kind: 'public-preview', impl: 'srv/public-preview-auth.cjs' });
  if (practice) {
    const { startNotificationWorker } = require('./dist/srv/notifications');
    server.once('close', startNotificationWorker(cds.db));
  }
  return server;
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

module.exports.persistentWorkspace = async ({ origin, provider, githubAccess = false, googleAccess = false,
  emailCodeAccess = !githubAccess && !googleAccess, localTest = false, port }) => {
  const address = new URL(origin);
  if (address.origin !== origin || address.username || address.password ||
      (address.protocol !== 'https:' && (!localTest || address.hostname !== '127.0.0.1' || process.env.NODE_ENV === 'production'))) {
    throw new Error('Configure the exact HTTPS workspace origin.');
  }
  if (cds.env.requires.db?.kind !== 'postgres') throw new Error('The durable workspace requires PostgreSQL.');
  const app = express();
  persistentApps.set(app, { origin, provider, githubAccess, googleAccess, emailCodeAccess, secure: address.protocol === 'https:' });
  cds.env.requires.auth = { kind: 'persistent-identity', impl: 'srv/persistent-auth.cjs' };
  cds.once('served', async () => {
    await cds.db.run('SELECT subject FROM enterpriseos_identity.members LIMIT 1');
    await cds.db.run('SELECT token_hash FROM enterpriseos_identity.sessions LIMIT 1');
    await cds.db.run('SELECT token_hash FROM enterpriseos_identity.invites LIMIT 1');
    if (!localTest) {
      const [{ active_role }] = await cds.db.run('SELECT current_user AS active_role');
      if (active_role !== 'enterpriseos_runtime') throw new Error('Use the restricted EnterpriseOS PostgreSQL runtime role.');
      const exposed = await cds.db.run(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        CROSS JOIN pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role') AND c.relkind IN ('r','v','p','m')
        AND (n.nspname='enterpriseos_identity' OR (n.nspname='public' AND c.relname ~ '^(enterpriseos_|procurementservice_|cds_outbox_)'))
        AND has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') LIMIT 1`);
      if (exposed.length) throw new Error('Remove Data API role access to EnterpriseOS PostgreSQL relations.');
    }
  });
  const server = await cds.server({ app, port, in_memory: false, cors: false, static: false, index: false });
  const { startNotificationWorker } = require('./dist/srv/notifications');
  server.once('close', startNotificationWorker(cds.db));
  return server;
};

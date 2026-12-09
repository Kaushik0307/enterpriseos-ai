const { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const cds = require('@sap/cds');
const express = require('express');

const cookieName = 'enterpriseos-session';
const idle = 30 * 60_000;
const lifetime = 8 * 60 * 60_000;
const cost = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const verify = promisify(scrypt);
const sessions = new Map();
const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/' };
const knownRoles = ['Requester', 'Approver', 'Buyer', 'Receiver', 'AccountsPayable', 'Auditor'];

function validUsername(username) {
  if (typeof username !== 'string' || username.length > 100) return false;
  return /^[a-z][a-z0-9.]{1,63}$/.test(username) ||
    /^[a-z0-9][a-z0-9._+%-]*@[a-z0-9]+(?:[.-][a-z0-9]+)*\.[a-z]{2,}$/.test(username);
}

function passwordRecord(password) {
  const salt = randomBytes(16);
  return { salt: salt.toString('hex'), hash: scryptSync(password, salt, 64, cost).toString('hex') };
}

function sessionKey(req) {
  const token = (req.get('Cookie') ?? '').split(';').map(pair => pair.trim())
    .find(pair => pair.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? createHash('sha256').update(token).digest('hex') : null;
}

function activeSession(req) {
  const key = sessionKey(req);
  const session = sessions.get(key);
  if (!session) return;
  const now = Date.now();
  if (session.expires <= now || session.lastSeen + idle <= now) {
    sessions.delete(key);
    return;
  }
  session.lastSeen = now;
  return session;
}

function mountSessions(app, records) {
  if (!Array.isArray(records) || !records.length || records.length > 50) throw new Error('Provision 1 to 50 local accounts.');
  const accounts = new Map(records.map(account => {
    if (!validUsername(account.username) ||
        typeof account.name !== 'string' || !account.name.trim() || !/^[A-Z][A-Z0-9_-]{1,23}$/.test(account.organization) ||
        !account.roles?.length || !account.roles.every(role => knownRoles.includes(role)) ||
        !/^[0-9a-f]{32}$/.test(account.salt) || !/^[0-9a-f]{128}$/.test(account.hash)) {
      throw new Error('Invalid local account record.');
    }
    return [account.username, account];
  }));
  if (accounts.size !== records.length) throw new Error('Local usernames must be unique.');
  const attempts = new Map();
  const standby = { salt: randomBytes(16).toString('hex'), hash: randomBytes(64).toString('hex') };
  let activeChecks = 0;

  function sameOrigin(req, res, next) {
    res.set('Cache-Control', 'no-store');
    if (req.get('Origin') !== `http://${req.get('Host')}`) {
      return res.status(403).json({ error: { message: 'A same-origin request is required.' } });
    }
    next();
  }

  app.post('/workbench/auth/login', sameOrigin, express.json({ limit: '2kb' }), async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!validUsername(username) || typeof password !== 'string' || Buffer.byteLength(password) > 256) {
      return res.status(401).json({ error: { message: 'The username or password is incorrect.' } });
    }
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    const bucket = accounts.has(username) ? username : 'unknown';
    const current = attempts.get(bucket) ?? { until: now + 60_000, count: 0 };
    if (current.count >= 5 || activeChecks >= 2) {
      return res.set('Retry-After', String(Math.max(1, Math.ceil((current.until - now) / 1_000))))
        .status(429).json({ error: { message: 'Too many sign-in attempts. Try again shortly.' } });
    }
    current.count++;
    attempts.set(bucket, current);
    const account = accounts.get(username);
    const stored = account ?? standby;
    activeChecks++;
    try {
      const key = await verify(password, Buffer.from(stored.salt, 'hex'), 64, cost);
      if (!timingSafeEqual(key, Buffer.from(stored.hash, 'hex')) || !account) {
        return res.status(401).json({ error: { message: 'The username or password is incorrect.' } });
      }
      attempts.delete(bucket);
      sessions.delete(sessionKey(req));
      for (const [id, item] of sessions) if (item.expires <= now || item.lastSeen + idle <= now) sessions.delete(id);
      if (sessions.size >= 256) return res.status(503).json({ error: { message: 'No session slots are available.' } });
      const token = randomBytes(32).toString('base64url');
      sessions.set(createHash('sha256').update(token).digest('hex'), { account, expires: now + lifetime, lastSeen: now });
      return res.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetime }).status(204).end();
    } finally {
      activeChecks--;
    }
  });
  app.post('/workbench/auth/logout', sameOrigin, (req, res) => {
    sessions.delete(sessionKey(req));
    res.clearCookie(cookieName, cookieOptions).status(204).end();
  });
}

function authentication(req, res, next) {
  const session = activeSession(req);
  if (!session) return res.status(401).json({ error: { message: 'Sign in to use the procurement workspace.' } });
  const { username, name, organization, roles, approvalLimit, approvalCurrency } = session.account;
  cds.context.user = new cds.User({ id: username, roles, attr: { organization, displayName: name, approvalLimit, approvalCurrency } });
  next();
}

module.exports = { mountSessions, authentication, passwordRecord };

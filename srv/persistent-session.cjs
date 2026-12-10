const { randomBytes, createHash } = require('node:crypto');
const express = require('express');
const cds = require('@sap/cds');
const { uuid } = require('./managed-auth.cjs');

const prefix = 'enterpriseos_identity.';
const ownerRoles = 'Requester,Approver,Buyer,Receiver,AccountsPayable,Auditor';
const cookieName = '__Host-enterpriseos';
const oauthCookie = '__Host-enterpriseos-oauth';
const sessionTime = 60 * 60_000;
const captured = new WeakMap();
const oauthAttempts = new WeakMap();
const sessions = prefix + 'sessions';
const members = prefix + 'members';
const invites = prefix + 'invites';
const guardToken = /^[A-Za-z0-9_-]{43}$/;
const organizationCode = /^(?:ORG|SAMPLE)_[A-F0-9]{16}$/;
const hash = token => createHash('sha256').update(token).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const sampleCode = subject => 'SAMPLE_' + hash(subject).slice(0, 16).toUpperCase();
const cleanEmail = value => {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
};

function capture(request) {
  const cookies = request.get('Cookie')?.split(';').map(part => part.trim()) ?? [];
  const value = name => cookies.find(part => part.startsWith(name + '='))?.slice(name.length + 1);
  const cookie = value(cookieName);
  if (cookie && guardToken.test(cookie)) captured.set(request, hash(cookie));
  const attempt = value(oauthCookie);
  if (attempt && /^(?:(?:github|google)\.)?[A-Za-z0-9_-]{43}(?:\.[A-Za-z0-9_-]{43})?$/.test(attempt)) {
    oauthAttempts.set(request, /^(github|google)\./.test(attempt) ? attempt : 'github.' + attempt);
  }
  delete request.headers.cookie;
}

async function active(request) {
  const session = captured.get(request);
  if (!session) return null;
  const [member] = await cds.db.run(
    `SELECT m.subject, m.organization, m.display_name, m.roles, m.owner
     FROM ${sessions} s JOIN ${members} m USING(subject, organization)
     WHERE s.token_hash=$1 AND s.expires_at>CURRENT_TIMESTAMP`, [session]);
  return member ?? null;
}

function error(status, message) {
  return Object.assign(new Error(message), { status });
}

function mount(app, { origin, provider, secure = true, githubAccess, googleAccess, emailCodeAccess }) {
  const window = 60_000;
  const limits = new Map();
  const opts = { httpOnly: true, secure, sameSite: 'strict', path: '/' };
  function rateLimit(kind, email) {
    const now = Date.now();
    for (const [key, value] of limits) if (value.until <= now) limits.delete(key);
    const keys = [kind + ':' + email, kind + ':all'];
    const entries = keys.map(key => limits.get(key) ?? { count: 0, until: now + window });
    const thresholds = kind === 'send' ? [2, 30] : [6, 120];
    if (entries.some((value, index) => value.count >= thresholds[index])) throw error(429, 'Please wait before trying again.');
    entries.forEach((value, index) => limits.set(keys[index], { ...value, count: value.count + 1 }));
  }
  const parser = express.json({ limit: '2kb' });

  function post(path, handler) {
    app.post('/workbench/auth/' + path, (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      if (req.get('Origin') !== origin) return res.status(403).json({ error: { message: 'A same-origin request is required.' } });
      next();
    }, parser, async (req, res) => {
      try { await handler(req, res); } catch (failure) {
        const status = [400, 401, 403, 404, 409, 429].includes(failure.status) ? failure.status : 503;
        if (status === 503) cds.log('identity').warn('Managed workspace request failed', { code: failure.code ?? failure.name });
        res.status(status).json({ error: { message: status === 503 ? 'Sign-in or workspace access is temporarily unavailable.' : failure.message } });
      }
    });
  }

  async function member(request) {
    const account = await active(request);
    if (!account) throw error(401, 'Sign in to continue.');
    return account;
  }

  if (emailCodeAccess) post('request-code', async (req, res) => {
    const email = cleanEmail(req.body?.email);
    if (!email) throw error(400, 'Enter a valid email address.');
    rateLimit('send', email);
    if (!(await provider.send(email))) throw error(429, 'Please wait before requesting another email code.');
    res.status(202).end();
  });

  if (emailCodeAccess) post('verify-code', async (req, res) => {
    const email = cleanEmail(req.body?.email);
    const code = req.body?.code;
    const invite = typeof req.body?.invite === 'string' ? req.body.invite.trim() : req.body?.invite;
    if (!email || typeof code !== 'string' || !/^\d{6,10}$/.test(code) || (invite != null && invite !== '' &&
        (typeof invite !== 'string' || !guardToken.test(invite)))) {
      throw error(400, 'Enter your email code and a valid invitation if you received one.');
    }
    rateLimit('verify', email);
    const identity = await provider.verify(email, code);
    if (!identity || identity.email !== email || !uuid.test(identity.subject)) throw error(401, 'The email code is incorrect or expired.');
    await establish(req, res, identity, invite);
    res.status(204).end();
  });

  async function establish(req, res, identity, invite) {
    const email = cleanEmail(identity?.email);
    if (!email || !uuid.test(identity?.subject ?? '')) throw error(401, 'A verified email address is required.');
    const subject = identity.subject.toLowerCase();
    const verifier = token();
    await cds.db.tx(async tx => {
      await tx.run('SELECT pg_advisory_xact_lock(hashtextextended($1, 3724))', [subject]);
      let organization;
      if (invite) {
        const [redeemed] = await tx.run(
          `WITH redeemed AS (
             DELETE FROM ${invites} WHERE token_hash=$1 AND recipient_hash=$2 AND expires_at>CURRENT_TIMESTAMP RETURNING organization
           ) SELECT organization FROM redeemed`,
          [hash(invite), hash(email)]);
        if (!redeemed) throw error(409, 'This invitation is unavailable for your email address.');
        organization = redeemed.organization;
        await tx.run(
          `INSERT INTO ${members} (subject,organization,display_name,roles) VALUES ($1,$2,$3,'Approver')
          ON CONFLICT (subject,organization) DO NOTHING`, [subject, organization, email]);
      } else {
        const [existing] = await tx.run(
          `SELECT organization FROM ${members} WHERE subject=$1 ORDER BY owner DESC,organization LIMIT 1`, [subject]);
        organization = existing?.organization;
        if (!organization) {
          organization = 'ORG_' + randomBytes(8).toString('hex').toUpperCase();
          await tx.run(cds.ql.INSERT.into('enterpriseos.Organizations').entries({ code: organization, name: 'My procurement workspace' }));
          await tx.run(
            `INSERT INTO ${members} (subject,organization,display_name,roles,owner) VALUES ($1,$2,$3,$4,TRUE)`,
            [subject, organization, email, ownerRoles]);
        }
      }
      if (captured.has(req)) await tx.run(`DELETE FROM ${sessions} WHERE token_hash=$1`, [captured.get(req)]);
      await tx.run(`DELETE FROM ${sessions} WHERE expires_at<=CURRENT_TIMESTAMP`);
      await tx.run(
        `INSERT INTO ${sessions} (token_hash,subject,organization,expires_at) VALUES ($1,$2,$3,$4)`,
        [hash(verifier), subject, organization, new Date(Date.now() + sessionTime).toISOString()]);
    });
    res.cookie(cookieName, verifier, { ...opts, maxAge: sessionTime });
  }

  for (const method of [githubAccess && 'github', googleAccess && 'google'].filter(Boolean)) {
    const callbackPath = `/workbench/auth/${method}/callback`;
    const oauthOpts = { ...opts, sameSite: 'lax' };
    post(method, async (req, res) => {
      const enabled = await provider.enabledProviders?.();
      if (enabled && enabled[method] !== true) throw error(404, 'This sign-in method is unavailable.');
      const invite = req.body?.invite ?? '';
      if (typeof invite !== 'string' || (invite && !guardToken.test(invite))) throw error(400, 'Check the invitation code.');
      const verifier = token();
      const authorize = provider.authorizeOAuth(method, origin + callbackPath, verifier);
      res.cookie(oauthCookie, invite ? `${method}.${verifier}.${invite}` : `${method}.${verifier}`, { ...oauthOpts, maxAge: 10 * 60_000 });
      res.status(201).json({ authorize });
    });

    app.get(callbackPath, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const [startedWith, verifier, invite] = oauthAttempts.get(req)?.split('.') ?? [];
      const { code } = req.query;
      if (startedWith !== method) return res.redirect(303, '/workbench/?signin=retry');
      res.clearCookie(oauthCookie, oauthOpts);
      if (typeof code !== 'string' || !uuid.test(code)) return res.redirect(303, '/workbench/?signin=retry');
      try {
        await establish(req, res, await provider.verifyOAuth(method, code, verifier), invite);
        return res.redirect(303, '/workbench/');
      } catch (failure) {
        if (failure.status !== 401 && failure.status !== 409) cds.log('identity').warn('Social sign-in failed', { method, code: failure.code ?? failure.name });
        return res.redirect(303, failure.status === 409 ? '/workbench/?signin=invite' : '/workbench/?signin=retry');
      }
    });
  }

  post('logout', async (req, res) => {
    if (captured.has(req)) await cds.db.run(`DELETE FROM ${sessions} WHERE token_hash=$1`, [captured.get(req)]);
    res.clearCookie(cookieName, opts).status(204).end();
  });

  app.get('/workbench/auth/workspaces', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const account = await active(req);
    if (!account) return res.status(401).json({ error: { message: 'Sign in to continue.' } });
    const workspaces = await cds.db.run(
      `SELECT m.organization AS code, o.name, m.owner FROM ${members} m
       JOIN enterpriseos_Organizations o ON o.code=m.organization WHERE m.subject=$1 ORDER BY m.owner DESC,o.name,m.organization`,
      [account.subject]);
    return res.json({ current: account.organization, workspaces });
  });

  post('workspace', async (req, res) => {
    const account = await member(req);
    const organization = req.body?.organization;
    if (typeof organization !== 'string' || !organizationCode.test(organization)) throw error(400, 'Choose an available workspace.');
    const rows = await cds.db.run(
      `WITH switched AS (
         UPDATE ${sessions} SET organization=$1 WHERE token_hash=$2 AND expires_at>CURRENT_TIMESTAMP AND subject=$3
         AND EXISTS(SELECT 1 FROM ${members} WHERE subject=$3 AND organization=$1) RETURNING organization
       ) SELECT organization FROM switched`,
      [organization, captured.get(req), account.subject]);
    if (!rows.length) throw error(404, 'Workspace is unavailable.');
    res.status(204).end();
  });

  post('sample-workspace', async (req, res) => {
    const account = await member(req);
    if (!account.owner) throw error(403, 'Only a workspace owner can load sample data.');
    const organization = sampleCode(account.subject);
    await cds.db.tx(async tx => {
      await tx.run('SELECT pg_advisory_xact_lock(hashtextextended($1, 3726))', [account.subject]);
      const [ownedSample] = await tx.run(`SELECT organization FROM ${members} WHERE subject=$1 AND organization=$2 AND owner`,
        [account.subject, organization]);
      if (!ownedSample) {
        await tx.run(cds.ql.INSERT.into('enterpriseos.Organizations').entries({ code: organization, name: 'Sample procurement workspace' }));
        await tx.run(`INSERT INTO ${members} (subject,organization,display_name,roles,owner) VALUES ($1,$2,$3,$4,TRUE)`,
          [account.subject, organization, account.display_name, ownerRoles]);
        await require('../scripts/demo-scenarios.cjs').seed(cds.services.ProcurementService, tx, { organization, owner: account.subject });
      }
      const result = await tx.run(`WITH switched AS (
        UPDATE ${sessions} SET organization=$1 WHERE token_hash=$2 AND subject=$3 AND expires_at>CURRENT_TIMESTAMP RETURNING organization
      ) SELECT organization FROM switched`, [organization, captured.get(req), account.subject]);
      if (!result.length) throw error(401, 'Sign in again to open the sample workspace.');
    });
    res.status(204).end();
  });

  post('invite-approver', async (req, res) => {
    const account = await member(req);
    if (!account.owner) throw error(403, 'Only the workspace owner can invite an approver.');
    const email = cleanEmail(req.body?.email);
    if (!email || email === account.display_name.toLowerCase()) throw error(400, 'Enter your approver’s email address.');
    const invitation = token();
    await cds.db.tx(async tx => {
      await tx.run('SELECT pg_advisory_xact_lock(hashtextextended($1, 3725))', [account.organization]);
      await tx.run(`DELETE FROM ${invites} WHERE organization=$1 AND expires_at<=CURRENT_TIMESTAMP`, [account.organization]);
      const [count] = await tx.run(`SELECT count(*)::int AS count FROM ${invites} WHERE organization=$1`, [account.organization]);
      if (count.count >= 10) throw error(409, 'Ten invitations are already open. Wait for one to be used or expire.');
      await tx.run(
        `INSERT INTO ${invites} (token_hash,recipient_hash,organization,created_by,expires_at) VALUES ($1,$2,$3,$4,$5)`,
        [hash(invitation), hash(email), account.organization, account.subject, new Date(Date.now() + 86_400_000).toISOString()]);
    });
    res.status(201).json({ invitation });
  });
}

async function authenticate(req, res, next) {
  const account = await active(req);
  if (!account) return res.status(401).json({ error: { message: 'Sign in to continue.' } });
  cds.context.user = new cds.User({
    id: account.subject, roles: account.roles.split(','),
    attr: { organization: account.organization, displayName: account.display_name, approvalCurrency: 'INR', approvalLimit: '250000.00' },
  });
  next();
}

module.exports = { mount, capture, authenticate };

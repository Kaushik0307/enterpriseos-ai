const { readFileSync, writeFileSync, mkdirSync, existsSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const { passwordRecord } = require('../srv/local-session.cjs');
const { signedInWorkspace } = require('../server');

const people = [
  ['ananya.rao', 'Ananya Rao', 'Requester'], ['arjun.mehta', 'Arjun Mehta', 'Approver'],
  ['kavya.nair', 'Kavya Nair', 'Buyer'], ['rohan.kulkarni', 'Rohan Kulkarni', 'Receiver'],
  ['meera.iyer', 'Meera Iyer', 'AccountsPayable'], ['aditi.sharma', 'Aditi Sharma', 'Auditor'],
  ['dev.patel', 'Dev Patel', 'Requester', 'HARBOR'],
];

async function start() {
  const directory = join(__dirname, '..', '.local-auth');
  const database = join(directory, 'accounts.json');
  if (!existsSync(database)) {
    mkdirSync(directory, { recursive: true });
    const access = [];
    const accounts = people.map(([username, name, role, organization = 'ASTER']) => {
      const password = randomBytes(18).toString('base64url');
      access.push(`${username}\t${password}\t${role}`);
      const limits = role === 'Approver' ? { approvalCurrency: 'INR', approvalLimit: '250000.00' } : {};
      return { username, name, organization, roles: [role], ...limits, ...passwordRecord(password) };
    });
    writeFileSync(join(directory, 'demo-access.tsv'), 'username\tpassword\trole\n' + access.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
    writeFileSync(database, JSON.stringify(accounts, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }
  const server = await signedInWorkspace(JSON.parse(readFileSync(database, 'utf8')), {
    port: Number(process.env.PORT ?? 4192),
    databaseFile: join(directory, 'demo-workspace.sqlite'),
  });
  const announce = () => console.log(`Workspace available at http://127.0.0.1:${server.address().port}/workbench/`);
  if (server.listening) announce();
  else server.once('listening', announce);
}

start().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

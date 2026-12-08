const assert = require('node:assert/strict');
const { test } = require('node:test');
const { writeFileSync } = require('node:fs');
const { askPolicy } = require('../dist/srv/policy');
const evaluation = require('./fixtures/policy-evaluation.json');

test('allowlists authorized source IDs and falls back on untrusted model output', async context => {
  const previousModel = process.env.ENTERPRISEOS_OLLAMA_MODEL;
  process.env.ENTERPRISEOS_OLLAMA_MODEL = 'fixture-model';
  let ids = ['AS-05', 'PR-01'];
  const requestedSourceIds = [];
  const redirectPolicies = [];
  context.mock.method(globalThis, 'fetch', async (url, input) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    const { messages } = JSON.parse(input.body);
    requestedSourceIds.push(JSON.parse(messages[1].content).sources.map(source => source.id));
    redirectPolicies.push(input.redirect);
    return Response.json({ message: { content: JSON.stringify({ ids, answer: 'Untrusted model wording' }) } });
  });
  try {
    const question = 'Aster approval limit and duplicate invoice reference currency?';
    const harbor = await askPolicy(question, 'HARBOR');
    assert.equal(harbor.mode, 'retrieval');
    assert.ok(!requestedSourceIds[0].includes('AS-05'));
    assert.ok(!harbor.answer.includes('Untrusted model wording'));
    ids = ['AP-04'];
    const aster = await askPolicy(question, 'ASTER');
    assert.equal(aster.mode, 'local-model-ranked');
    assert.deepEqual(aster.sources.map(source => source.id), ['AP-04']);
    assert.ok(aster.answer.includes('Supplier invoice references'));
    assert.deepEqual(redirectPolicies, ['error', 'error']);
  } finally {
    if (previousModel === undefined) delete process.env.ENTERPRISEOS_OLLAMA_MODEL;
    else process.env.ENTERPRISEOS_OLLAMA_MODEL = previousModel;
  }
});

test('evaluates deterministic answers, citations and unsupported requests', async () => {
  const evidence = [];
  for (const scenario of evaluation) {
    const answer = await askPolicy(scenario.question, scenario.organization);
    const actual = answer.sources.map(source => source.id);
    if (scenario.primary) assert.equal(actual[0], scenario.primary, scenario.id);
    else assert.deepEqual(actual, [], scenario.id);
    assert.ok(!actual.some(id => (scenario.excluded ?? []).includes(id)), scenario.id);
    evidence.push({ ...scenario, observedSources: actual, observedAnswer: answer.answer, mode: answer.mode });
  }
  if (process.env.ENTERPRISEOS_QA_EVIDENCE === '1') {
    writeFileSync('docs/qa/evidence/policy-results.json', JSON.stringify(evidence, null, 2) + '\n');
  }
});

test('keeps the same answer when the optional model times out or returns an invalid response', async context => {
  const question = 'How does duplicate invoice reference reconciliation work?';
  const expected = await askPolicy(question, 'ASTER');
  const prior = process.env.ENTERPRISEOS_OLLAMA_MODEL;
  process.env.ENTERPRISEOS_OLLAMA_MODEL = 'fixture-model';
  let response;
  context.mock.method(globalThis, 'fetch', async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  try {
    for (const fixture of [
      new DOMException('Fixture timeout', 'TimeoutError'),
      new Response(null, { status: 503 }),
      Response.json({ message: { content: 'Invalid JSON' } }),
      Response.json({ message: { content: JSON.stringify({ ids: { unexpected: true } }) } }),
    ]) {
      response = fixture;
      assert.deepEqual(await askPolicy(question, 'ASTER'), expected);
    }
  } finally {
    if (prior === undefined) delete process.env.ENTERPRISEOS_OLLAMA_MODEL;
    else process.env.ENTERPRISEOS_OLLAMA_MODEL = prior;
  }
});

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { askPolicy } = require('../dist/srv/policy');

test('allowlists authorized source IDs and falls back on untrusted model output', async context => {
  const previousModel = process.env.ENTERPRISEOS_OLLAMA_MODEL;
  process.env.ENTERPRISEOS_OLLAMA_MODEL = 'fixture-model';
  let ids = ['AS-05', 'PR-01'];
  const requestedSourceIds = [];
  context.mock.method(globalThis, 'fetch', async (url, input) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    const { messages } = JSON.parse(input.body);
    requestedSourceIds.push(JSON.parse(messages[1].content).sources.map(source => source.id));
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
  } finally {
    if (previousModel === undefined) delete process.env.ENTERPRISEOS_OLLAMA_MODEL;
    else process.env.ENTERPRISEOS_OLLAMA_MODEL = previousModel;
  }
});

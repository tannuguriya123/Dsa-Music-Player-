const test = require('node:test');
const assert = require('node:assert/strict');

const baseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:5000';

test('health endpoint reports a ready API', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.ok(body.timestamp);
});

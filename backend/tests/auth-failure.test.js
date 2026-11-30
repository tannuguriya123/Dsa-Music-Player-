const test = require('node:test');
const assert = require('node:assert/strict');

const baseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:5000';

test('protected endpoints reject missing credentials', async () => {
  const response = await fetch(`${baseUrl}/api/playlists`);
  assert.equal(response.status, 401);

  const body = await response.json();
  assert.equal(body.error, 'Authentication required');
});

test('login rejects invalid credentials', async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: `missing_${Date.now()}`,
      password: 'not-the-password',
    }),
  });
  assert.equal(response.status, 401);
});

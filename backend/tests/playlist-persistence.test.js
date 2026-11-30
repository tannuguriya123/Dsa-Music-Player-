const test = require('node:test');
const assert = require('node:assert/strict');

const baseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:5000';

test('registers, creates, reads, and deletes a persisted playlist', async () => {
  const suffix = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const registerResponse = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: `runtime_${suffix.slice(0, 18)}`,
      email: `runtime_${suffix}@example.com`,
      password: 'RuntimeTest123!',
    }),
  });
  assert.equal(registerResponse.status, 201);
  const session = await registerResponse.json();
  assert.ok(session.accessToken);

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session.accessToken}`,
  };
  const playlistName = `Runtime Playlist ${suffix}`;

  const createResponse = await fetch(`${baseUrl}/api/playlists`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: playlistName }),
  });
  assert.equal(createResponse.status, 201);
  const created = await createResponse.json();
  assert.equal(created.playlist.name, playlistName);

  const readResponse = await fetch(`${baseUrl}/api/playlists`, { headers });
  assert.equal(readResponse.status, 200);
  const read = await readResponse.json();
  assert.ok(read.playlists.some((playlist) => playlist.id === created.playlist.id));

  const deleteResponse = await fetch(`${baseUrl}/api/playlists/${created.playlist.id}`, {
    method: 'DELETE',
    headers,
  });
  assert.equal(deleteResponse.status, 200);
});

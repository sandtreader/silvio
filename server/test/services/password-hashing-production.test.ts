// The cheap test hashing (test/setup.ts) must not hide what production
// does: with argon2 unmocked, register() hashes at argon2id's full default
// cost (64 MiB, t=3, p=4).

import { describe, it, expect, vi } from 'vitest';
import { register } from '../../src/services/auth.js';
import { SqliteStorage } from '../../src/storage/sqlite/index.js';

vi.unmock('argon2');

describe('password hashing in production', () => {
  it('uses argon2id at its default cost', async () => {
    const storage = new SqliteStorage(':memory:');
    await register(storage, { email: 'alice@example.com', password: 'password-alice' });
    const creds = await storage.credentialsForEmail('alice@example.com');
    expect(creds?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
  });
});

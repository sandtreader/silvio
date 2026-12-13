// The suite hashes passwords at minimal argon2 cost (test/setup.ts): at
// production cost every register() in a beforeEach costs ~100ms.

import { describe, it, expect } from 'vitest';
import { register } from '../../src/services/auth.js';
import { SqliteStorage } from '../../src/storage/sqlite/index.js';

describe('password hashing under test', () => {
  it('uses minimal argon2id parameters', async () => {
    const storage = new SqliteStorage(':memory:');
    await register(storage, { email: 'alice@example.com', password: 'password-alice' });
    const creds = await storage.credentialsForEmail('alice@example.com');
    expect(creds?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=1024,t=2,p=1\$/);
  });
});

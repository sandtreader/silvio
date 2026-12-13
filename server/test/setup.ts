// Runs before every test file. Production-cost argon2 (64 MiB, t=3, p=4) is
// ~100ms a hash, and API tests register users in every beforeEach, so tests
// hash at argon2id's minimum cost instead. verify() reads the cost from the
// stored hash, so verification is cheap too. Production code is untouched;
// test/services/password-hashing-production.test.ts unmocks and pins it.

import { vi } from 'vitest';

vi.mock('argon2', async (importOriginal) => {
  const real = await importOriginal<typeof import('argon2')>();
  const CHEAP = { memoryCost: 1024, timeCost: 2, parallelism: 1 };
  const hash = ((password: Buffer | string, options?: Parameters<typeof real.hash>[1]) =>
    real.hash(password, { ...options, ...CHEAP })) as typeof real.hash;
  return { ...real, hash, default: { ...real, hash } };
});

// Operator console landing summary (#28): per-group counts the operator can
// see at a glance — aggregates only, never member names or balances.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/api/app.js';
import { register } from '../../src/services/auth.js';
import { apply, approve } from '../../src/services/membership.js';
import { sendPayment } from '../../src/services/trading.js';
import { operatorSummary } from '../../src/services/stats.js';
import { SqliteStorage } from '../../src/storage/sqlite/index.js';
import type { Currency, Group, Member } from '../../src/types.js';

interface SummaryRow {
  groupId: string;
  slug: string;
  name: string;
  status: string;
  members: number;
  applications: number;
  tradingMembers: number;
  tradesThisMonth: number;
  lastTradeAt?: string;
}

describe('operator summary', () => {
  let storage: SqliteStorage;
  let app: FastifyInstance;
  let cam: Group;
  let ox: Group;
  let cams: Currency;

  async function makeMember(group: Group, name: string, approved = true): Promise<Member> {
    const email = `${name.toLowerCase()}@example.com`;
    const user = await register(storage, { email, password: `password-${name}` });
    const applied = await apply(storage, {
      groupId: group.id, displayName: name, personName: name, email, userId: user.id,
    });
    return approved ? approve(storage, applied.member.id) : applied.member;
  }

  async function operatorCookie(): Promise<string> {
    const res = await app.inject({
      method: 'POST', url: '/api/v1/operator/login',
      payload: { email: 'op@example.com', password: 'operator-pass' },
    });
    expect(res.statusCode).toBe(200);
    const cookie = res.cookies.find((c) => c.name === 'silvio_session');
    return `silvio_session=${cookie!.value}`;
  }

  beforeEach(async () => {
    storage = new SqliteStorage(':memory:');
    const op = await register(storage, { email: 'op@example.com', password: 'operator-pass' });
    await storage.setOperator(op.id, true);

    cam = await storage.createGroup({ slug: 'cam', name: 'CamLETS' });
    cams = await storage.createCurrency({ groupId: cam.id, code: 'CAM', name: 'Cams', scale: 2 });
    await storage.createAccount({ groupId: cam.id, currencyId: cams.id, type: 'community' });
    const alice = await makeMember(cam, 'Alice');
    const bob = await makeMember(cam, 'Bob');
    const carol = await makeMember(cam, 'Carol'); // never trades
    await makeMember(cam, 'Dave', false); // still an application
    const erin = await makeMember(cam, 'Erin');
    await storage.setMemberStatus(erin.id, 'closed'); // left: not counted
    await storage.setMemberStatus(carol.id, 'away'); // away still a member

    const persons = await storage.personsForMember(alice.id);
    for (const amount of [500, 250]) {
      await sendPayment(storage, {
        groupId: cam.id, payerMemberId: alice.id, payeeMemberId: bob.id,
        currencyId: cams.id, amount, actorPersonId: persons[0]!.id, channel: 'web',
      });
    }

    ox = await storage.createGroup({ slug: 'ox', name: 'OxLETS' });
    await storage.updateGroup(ox.id, { status: 'suspended' });

    app = await buildApp(storage);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    storage.close();
  });

  it('counts members, applications and recent trading per group', async () => {
    const rows = await operatorSummary(storage, new Date().toISOString());
    const byslug = new Map(rows.map((row) => [row.slug, row]));

    const camRow = byslug.get('cam')!;
    expect(camRow).toMatchObject({
      groupId: cam.id, name: 'CamLETS', status: 'active',
      members: 3, // Alice, Bob, Carol (away); not Dave (applied) nor Erin (closed)
      applications: 1,
      tradingMembers: 2,
      tradesThisMonth: 2,
    });
    expect(camRow.lastTradeAt).toBeDefined();

    const oxRow = byslug.get('ox')!;
    expect(oxRow).toMatchObject({
      status: 'suspended', members: 0, applications: 0,
      tradingMembers: 0, tradesThisMonth: 0,
    });
    expect(oxRow.lastTradeAt).toBeUndefined();
  });

  it('trading members only count trades within the last 30 days', async () => {
    const later = new Date(Date.now() + 31 * 86_400_000).toISOString();
    const rows = await operatorSummary(storage, later);
    const camRow = rows.find((row) => row.slug === 'cam')!;
    expect(camRow.tradingMembers).toBe(0);
    expect(camRow.tradesThisMonth).toBe(0);
    expect(camRow.lastTradeAt).toBeDefined();
  });

  it('is served to operators only, as aggregates', async () => {
    const anon = await app.inject({ method: 'GET', url: '/api/v1/operator/summary' });
    expect(anon.statusCode).toBe(401);

    const res = await app.inject({
      method: 'GET', url: '/api/v1/operator/summary',
      headers: { cookie: await operatorCookie() },
    });
    expect(res.statusCode).toBe(200);
    const { groups } = res.json() as { groups: SummaryRow[] };
    expect(groups).toHaveLength(2);
    const camRow = groups.find((row) => row.slug === 'cam')!;
    expect(camRow).toMatchObject({ members: 3, applications: 1, tradingMembers: 2 });
    // nothing member-level leaks through the aggregate
    expect(JSON.stringify(groups)).not.toContain('Alice');
  });
});

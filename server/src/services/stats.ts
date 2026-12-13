// Admin dashboard stats (plan.md: "Dashboard statistics/graphs of balance
// distribution, currency flow over time"; todo adds velocity and dormancy).
// Composes the storage aggregates for one currency; the UI draws the graphs.

import type { Storage } from '../storage/interface.js';
import type { Group, Id } from '../types.js';

export interface MemberBalance {
  memberId: Id;
  displayName: string;
  balance: number;
}

export interface FlowBucket {
  month: string; // 'YYYY-MM'
  volume: number;
  trades: number;
}

export interface DormantMember {
  memberId: Id;
  displayName: string;
  lastTradeAt?: string; // absent = never traded
}

export interface DashboardStats {
  balances: MemberBalance[];
  flow: FlowBucket[];
  velocity: number;
  dormant: DormantMember[];
}

const FLOW_MONTHS = 12;
const VELOCITY_WINDOW_DAYS = 30;
const DORMANT_AFTER_DAYS = 90;

function daysBefore(nowIso: string, days: number): string {
  return new Date(Date.parse(nowIso) - days * 86_400_000).toISOString();
}

export async function dashboardStats(
  storage: Storage,
  groupId: Id,
  currencyId: Id,
  nowIso: string,
): Promise<DashboardStats> {
  const members = await storage.listMembers(groupId);
  const names = new Map(members.map((member) => [member.id, member.displayName]));

  const balances: MemberBalance[] = [];
  for (const row of await storage.memberBalances(groupId, currencyId)) {
    const displayName = names.get(row.memberId);
    if (displayName === undefined) continue; // a closed member's lingering account
    balances.push({ memberId: row.memberId, displayName, balance: row.balance });
  }
  balances.sort((a, b) => b.balance - a.balance);

  const flow = await storage.monthlyTradeFlow(groupId, currencyId, FLOW_MONTHS);

  // Velocity: volume traded in the window over the positive money supply.
  const volume = await storage.tradeVolumeSince(
    groupId, currencyId, daysBefore(nowIso, VELOCITY_WINDOW_DAYS),
  );
  const supply = balances.reduce((sum, b) => sum + Math.max(b.balance, 0), 0);
  const velocity = supply > 0 ? volume / supply : 0;

  const lastTrades = new Map(
    (await storage.lastTradeAt(groupId)).map((row) => [row.memberId, row.lastTradeAt]),
  );
  const cutoff = daysBefore(nowIso, DORMANT_AFTER_DAYS);
  const dormant: DormantMember[] = [];
  for (const member of members) {
    if (member.status !== 'active') continue;
    const last = lastTrades.get(member.id);
    if (last !== undefined && last >= cutoff) continue;
    const entry: DormantMember = { memberId: member.id, displayName: member.displayName };
    if (last !== undefined) entry.lastTradeAt = last;
    dormant.push(entry);
  }
  // Never-traded first, then longest-quiet first.
  dormant.sort((a, b) => (a.lastTradeAt ?? '').localeCompare(b.lastTradeAt ?? ''));

  return { balances, flow, velocity, dormant };
}

// --- Operator console summary (#28) ------------------------------------------

/** One group's health in aggregate: counts only, never member-level data,
 *  since the operator sits outside every tenant. */
export interface OperatorGroupSummary {
  groupId: Id;
  slug: string;
  name: string;
  status: Group['status'];
  /** Current members: active, away or suspended (not applicants, not closed). */
  members: number;
  /** Applications awaiting the group's approval. */
  applications: number;
  /** Members with a committed trade in the last 30 days. */
  tradingMembers: number;
  /** Committed trades in the current calendar month, all currencies. */
  tradesThisMonth: number;
  lastTradeAt?: string;
}

const TRADING_WINDOW_DAYS = 30;

export async function operatorSummary(
  storage: Storage,
  nowIso: string,
): Promise<OperatorGroupSummary[]> {
  const thisMonth = nowIso.slice(0, 7);
  const cutoff = daysBefore(nowIso, TRADING_WINDOW_DAYS);
  const rows: OperatorGroupSummary[] = [];
  for (const group of await storage.listGroups()) {
    let members = 0;
    let applications = 0;
    const current = new Set<Id>();
    for (const member of await storage.listMembers(group.id)) {
      if (member.status === 'applied') applications += 1;
      else if (member.status !== 'closed') {
        members += 1;
        current.add(member.id);
      }
    }

    let tradingMembers = 0;
    let lastTradeAt: string | undefined;
    for (const row of await storage.lastTradeAt(group.id)) {
      if (current.has(row.memberId) && row.lastTradeAt >= cutoff && row.lastTradeAt <= nowIso) {
        tradingMembers += 1;
      }
      if (lastTradeAt === undefined || row.lastTradeAt > lastTradeAt) lastTradeAt = row.lastTradeAt;
    }

    // A trade moves one currency, so per-currency counts sum without overlap.
    let tradesThisMonth = 0;
    for (const currency of await storage.listCurrencies(group.id)) {
      const flow = await storage.monthlyTradeFlow(group.id, currency.id, 1);
      tradesThisMonth += flow.find((bucket) => bucket.month === thisMonth)?.trades ?? 0;
    }

    const row: OperatorGroupSummary = {
      groupId: group.id,
      slug: group.slug,
      name: group.name,
      status: group.status,
      members,
      applications,
      tradingMembers,
      tradesThisMonth,
    };
    if (lastTradeAt !== undefined) row.lastTradeAt = lastTradeAt;
    rows.push(row);
  }
  return rows;
}

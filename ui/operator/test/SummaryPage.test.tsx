import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { SummaryPage } from '../src/pages/SummaryPage';
import { makeMockApi, makeSummaryRow } from './mockApi';

describe('SummaryPage', () => {
  it('totals the platform and lists each group (#28)', async () => {
    const api = makeMockApi();
    api.operatorSummary.mockResolvedValue([
      makeSummaryRow({
        groupId: 'g-1', name: 'CamLETS', members: 40, applications: 2,
        tradingMembers: 12, tradesThisMonth: 30, lastTradeAt: '2026-12-10T09:00:00Z',
      }),
      makeSummaryRow({
        groupId: 'g-2', slug: 'oxlets', name: 'OxLETS', status: 'suspended',
        members: 9, applications: 1, tradingMembers: 0, tradesThisMonth: 0,
      }),
    ]);

    const { container } = render(<SummaryPage api={api} />);

    const tile = async (label: string) => {
      await screen.findByText('Pending applications');
      return within(container.querySelector(`[data-stat="${label}"]`) as HTMLElement);
    };
    expect((await tile('Groups')).getByText('2')).toBeInTheDocument();
    expect((await tile('Groups')).getByText('1 active, 1 suspended')).toBeInTheDocument();
    expect((await tile('Members')).getByText('49')).toBeInTheDocument();
    expect((await tile('Pending applications')).getByText('3')).toBeInTheDocument();
    expect((await tile('Trading in last 30 days')).getByText('12')).toBeInTheDocument();
    expect((await tile('Trades this month')).getByText('30')).toBeInTheDocument();

    // Per-group table, biggest group first
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('CamLETS')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('OxLETS')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('suspended')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Never')).toBeInTheDocument();
  });

  it('says so when no groups exist yet', async () => {
    const api = makeMockApi();
    api.operatorSummary.mockResolvedValue([]);
    render(<SummaryPage api={api} />);
    expect(await screen.findByText(/No groups provisioned yet/)).toBeInTheDocument();
  });
});

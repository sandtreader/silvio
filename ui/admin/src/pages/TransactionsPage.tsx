// Transactions admin page: search and list the group's transactions via
// GET /admin/transactions, and reverse a committed one from its row
// (decision #5/#6 — committed entries are immutable; a reversal is a
// compensating transaction linked via reversesId).

import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
  styled,
} from '@mui/material';
import UndoIcon from '@mui/icons-material/Undo';
import { FilteredView } from '@sandtreader/rafiki';
import {
  formatAmount,
  type AdminEntry,
  type AdminTransaction,
  type TxState,
} from '@silvio/ui-shared';
import { api as realApi, type AdminApi } from '../api';
import { useCurrencies, type CurrencyOption } from '../currencies';
import { scaleFor } from '../money';

const LIMIT = 50;

/** Half MUI's small-table side padding: part of what fits the table beside
 * the menu drawer at 1024px. */
const Cell = styled(TableCell)({ paddingLeft: 8, paddingRight: 8 });

const STATE_COLOURS: Record<TxState, 'default' | 'success' | 'warning' | 'error'> = {
  pending: 'warning',
  committed: 'success',
  declined: 'error',
  cancelled: 'default',
  expired: 'default',
};

/** The transaction's magnitude per currency: the sum of its positive legs,
 * minor units. Legs are zero-sum per currency (#6), so magnitudes in
 * different currencies are never added together. */
function amountsByCurrency(tx: AdminTransaction): Map<string, number> {
  const amounts = new Map<string, number>();
  for (const entry of tx.entries ?? []) {
    if (entry.amount > 0)
      amounts.set(entry.currencyId, (amounts.get(entry.currencyId) ?? 0) + entry.amount);
  }
  return amounts;
}

/** Amounts at each currency's scale; codes only when the group has several,
 * where a bare number would be ambiguous. */
function describeAmount(tx: AdminTransaction, currencies: CurrencyOption[]): string {
  return [...amountsByCurrency(tx)]
    .map(([currencyId, minor]) => {
      const text = formatAmount(minor, scaleFor(currencies, currencyId));
      const code = currencies.find((c) => c.id === currencyId)?.code;
      return currencies.length > 1 && code !== undefined ? `${text} ${code}` : text;
    })
    .join(', ');
}

/** Human label for one enriched leg: member name when known, gateway
 * counterparty ref otherwise, else the bare account type (e.g. 'system'). */
function entryLabel(entry: AdminEntry): string {
  return entry.displayName ?? entry.counterpartyRef ?? entry.accountType;
}

/** From = debited legs (amount < 0), To = credited legs, joined for display. */
function legsOf(tx: AdminTransaction, sign: 1 | -1): string {
  return (tx.entries ?? [])
    .filter((entry) => Math.sign(entry.amount) === sign)
    .map(entryLabel)
    .join(', ');
}

export function TransactionsPage({ api = realApi }: { api?: AdminApi }) {
  const [q, setQ] = useState('');
  const [transactions, setTransactions] = useState<AdminTransaction[]>();
  const [total, setTotal] = useState(0);
  const [confirming, setConfirming] = useState<AdminTransaction>();
  const currencies = useCurrencies(api);

  const search = useCallback(
    async (offset = 0) => {
      const result = await api.adminTransactions({
        ...(q.trim() === '' ? {} : { q: q.trim() }),
        limit: LIMIT,
        offset,
      });
      if (result === undefined) return;
      setTotal(result.total);
      setTransactions((previous) =>
        offset === 0
          ? result.transactions
          : [...(previous ?? []), ...result.transactions],
      );
    },
    [api, q],
  );

  useEffect(() => {
    void search();
  }, [search]);

  const reverse = async () => {
    const target = confirming;
    setConfirming(undefined);
    if (target === undefined) return;
    await api.adminReverse(target.id);
    await search();
  };

  const shown = transactions ?? [];

  return (
    <Stack spacing={2} sx={{ marginTop: 2 }}>
      <Typography variant="h5">Transactions</Typography>
      {/* Server mode (onFilterChange): FilteredView debounces the typed
          filter into q, and the q effect above re-queries from offset 0 —
          no client-side filtering. Only mounted once the first page loads
          so its empty-list alert can't flash while loading. */}
      {transactions !== undefined && (
        <FilteredView items={shown} onFilterChange={(filter) => setQ(filter)}>
          {(filtered) => (
            // Sized to fit beside the menu drawer at 1024px: compact
            // padding and an icon-only Reverse. contain keeps the table's
            // min-content out of the page's width, so anything wider (long
            // names, narrower windows) scrolls inside this box instead of
            // sideways across the whole page.
            <TableContainer component={Paper} sx={{ contain: 'inline-size' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <Cell>Seq</Cell>
                    <Cell>Date</Cell>
                    <Cell>Type</Cell>
                    <Cell>State</Cell>
                    <Cell>From</Cell>
                    <Cell>To</Cell>
                    <Cell>Description</Cell>
                    <Cell align="right">Amount</Cell>
                    <Cell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filtered.map((tx) => (
                    <TableRow key={tx.id}>
                      <Cell>{tx.seq ?? '—'}</Cell>
                      <Cell sx={{ whiteSpace: 'nowrap' }}>
                        {tx.createdAt.slice(0, 10)}
                      </Cell>
                      <Cell>{tx.type}</Cell>
                      <Cell>
                        <Chip
                          label={tx.state}
                          size="small"
                          color={STATE_COLOURS[tx.state]}
                        />
                      </Cell>
                      <Cell>{legsOf(tx, -1)}</Cell>
                      <Cell>{legsOf(tx, 1)}</Cell>
                      <Cell>{tx.description}</Cell>
                      <Cell align="right">{describeAmount(tx, currencies)}</Cell>
                      <Cell align="right">
                        {/* Already-reversed rows show a chip, not the action:
                            reversing twice is legal on the ledger but never
                            what an admin means from here (#25). */}
                        {tx.state === 'committed' &&
                          (tx.reversedById !== undefined ? (
                            <Chip label="reversed" size="small" color="default" />
                          ) : (
                            <Tooltip title="Reverse">
                              <IconButton
                                size="small"
                                color="error"
                                aria-label="Reverse"
                                onClick={() => setConfirming(tx)}
                              >
                                <UndoIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          ))}
                      </Cell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </FilteredView>
      )}
      {total > shown.length && (
        <Stack direction="row">
          <Button onClick={() => void search(shown.length)}>
            Load more ({shown.length} of {total})
          </Button>
        </Stack>
      )}

      {/* Reversal confirmation */}
      <Dialog open={confirming !== undefined} onClose={() => setConfirming(undefined)}>
        <DialogTitle>Reverse transaction?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Posts a compensating transaction undoing every leg of{' '}
            <strong>{confirming?.description ?? confirming?.id}</strong>. The original
            stays on the ledger. This cannot itself be undone except by another
            reversal.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(undefined)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void reverse()}>
            Confirm
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

// Summary page (#28): the console's landing page — platform totals as stat
// tiles over a per-group table. Aggregate counts only; the operator never
// sees member-level data.

import { useEffect, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { OperatorGroupSummary } from '@silvio/ui-shared';
import { api as realApi, type OperatorApi } from '../api';

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail?: string;
}) {
  return (
    <Card data-stat={label} sx={{ minWidth: 180, flex: '1 1 180px' }}>
      <CardContent>
        <Typography variant="body2" color="text.secondary">
          {label}
        </Typography>
        <Typography variant="h4" component="p">
          {value}
        </Typography>
        {detail !== undefined && (
          <Typography variant="body2" color="text.secondary">
            {detail}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

const sum = (rows: OperatorGroupSummary[], field: keyof OperatorGroupSummary) =>
  rows.reduce((total, row) => total + (row[field] as number), 0);

export function SummaryPage({ api = realApi }: { api?: OperatorApi }) {
  const [rows, setRows] = useState<OperatorGroupSummary[]>();

  useEffect(() => {
    void api.operatorSummary().then((listed) => {
      if (listed !== undefined)
        setRows(
          [...listed].sort(
            (a, b) => b.members - a.members || a.name.localeCompare(b.name),
          ),
        );
    });
  }, [api]);

  const suspended = rows?.filter((row) => row.status === 'suspended').length ?? 0;

  return (
    <Stack spacing={2} sx={{ marginTop: 2 }}>
      <Typography variant="h5" component="h1">
        Summary
      </Typography>
      {rows !== undefined && rows.length === 0 && (
        <Typography color="text.secondary">
          No groups provisioned yet. Use Provision group to create the first.
        </Typography>
      )}
      {rows !== undefined && rows.length > 0 && (
        <>
          {/* Equal-width tiles: a wrapped tile never stretches the row */}
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            }}
          >
            <Stat
              label="Groups"
              value={rows.length}
              detail={`${rows.length - suspended} active, ${suspended} suspended`}
            />
            <Stat label="Members" value={sum(rows, 'members')} />
            <Stat label="Pending applications" value={sum(rows, 'applications')} />
            <Stat label="Trading in last 30 days" value={sum(rows, 'tradingMembers')} />
            <Stat label="Trades this month" value={sum(rows, 'tradesThisMonth')} />
          </Box>
          <TableContainer component={Paper} sx={{ contain: 'inline-size' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Group</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Members</TableCell>
                  <TableCell align="right">Applications</TableCell>
                  <TableCell align="right">Trading (30 days)</TableCell>
                  <TableCell align="right">Trades this month</TableCell>
                  <TableCell>Last trade</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.groupId}>
                    <TableCell>{row.name}</TableCell>
                    <TableCell>
                      <Chip
                        label={row.status}
                        size="small"
                        color={row.status === 'active' ? 'success' : 'warning'}
                      />
                    </TableCell>
                    <TableCell align="right">{row.members}</TableCell>
                    <TableCell align="right">{row.applications}</TableCell>
                    <TableCell align="right">{row.tradingMembers}</TableCell>
                    <TableCell align="right">{row.tradesThisMonth}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {row.lastTradeAt === undefined
                        ? 'Never'
                        : new Date(row.lastTradeAt).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Stack>
  );
}

// The console must not land on a blank page after login (#28): the Summary
// menu item carries Rafiki's isDefault.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Framework,
  type AuthenticationProvider,
  type SessionState,
} from '@sandtreader/rafiki';
import { buildMenu } from '../src/menu';
import { makeMockApi, makeSummaryRow } from './mockApi';

const fakeAuth: AuthenticationProvider = {
  login: async (userId: string) =>
    ({
      loggedIn: true,
      userId,
      userName: userId,
      capabilities: ['operator.*'],
      hasCapability: () => true,
    }) as unknown as SessionState,
  logout: async () => {},
};

describe('operator console landing', () => {
  it('shows the summary straight after login', async () => {
    const api = makeMockApi();
    api.operatorSummary.mockResolvedValue([makeSummaryRow({ name: 'CamLETS' })]);
    render(
      <Framework authProvider={fakeAuth} menuProvider={buildMenu(api)} title="Silvio Operator" />,
    );

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/User name/), 'op@example.com');
    await user.type(screen.getByLabelText(/Password/), 'pw');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Summary' })).toBeInTheDocument();
    expect(await screen.findByText('CamLETS')).toBeInTheDocument();
  });
});

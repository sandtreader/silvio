// Operator console shell (#21) with a landing page (#28). Rafiki's Framework
// shows no content until a menu item is clicked and has no prop for a
// default, so on login the app selects the landing item itself through the
// rendered menu — the only hook Rafiki offers.

import {
  Framework,
  type AuthenticationProvider,
  type MenuProvider,
  type SessionState,
} from '@sandtreader/rafiki';
import { LANDING_PAGE_ID } from './menu';

const LANDING_WAIT_MS = 5000;

/** Click the landing menu item once Rafiki has rendered the filtered menu. */
function selectLandingPage(): void {
  const selector = `[data-testid="menuitem.${LANDING_PAGE_ID}"] .MuiListItemButton-root`;
  const tryClick = (): boolean => {
    const button = document.querySelector<HTMLElement>(selector);
    button?.click();
    return button !== null;
  };
  if (tryClick()) return;
  const observer = new MutationObserver(() => {
    if (tryClick()) observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), LANDING_WAIT_MS);
}

export function OperatorApp({
  authProvider,
  menuProvider,
}: {
  authProvider: AuthenticationProvider;
  menuProvider: MenuProvider;
}) {
  return (
    <Framework
      authProvider={authProvider}
      menuProvider={menuProvider}
      title="Silvio Operator"
      onSessionChange={(session: SessionState) => {
        if (session.loggedIn) selectLandingPage();
      }}
    />
  );
}

// Operator navigation (decision #21): Rafiki MenuStructure. Every page
// requires an operator.* capability, granted as a static set on login
// (auth.ts) — there is no finer capability model at the platform tier.

import { MenuStructure, StaticMenuProvider } from '@sandtreader/rafiki';
import { api as realApi, type OperatorApi } from './api';
import { GroupsPage } from './pages/GroupsPage';
import { ProvisionPage } from './pages/ProvisionPage';
import { SummaryPage } from './pages/SummaryPage';

interface PageDefinition {
  id: string;
  name: string;
  icon: string; // Material Icons font name, snake_case
  content: JSX.Element;
  requirements: string[];
  isDefault?: boolean;
}

const pages = (api: OperatorApi): PageDefinition[] => [
  // Platform at a glance (#28): totals and per-group aggregate counts; the
  // console opens here on login.
  {
    id: 'summary',
    name: 'Summary',
    icon: 'insights',
    content: <SummaryPage api={api} />,
    requirements: ['operator.groups'],
    isDefault: true,
  },
  // All groups with per-group management (#20): rename, suspend/reinstate,
  // plan, operator notes, domains.
  {
    id: 'groups',
    name: 'Groups',
    icon: 'groups',
    content: <GroupsPage api={api} />,
    requirements: ['operator.groups'],
  },
  // Provision a new tenant (decision #2 via POST /operator/groups).
  {
    id: 'provision',
    name: 'Provision group',
    icon: 'add_business',
    content: <ProvisionPage api={api} />,
    requirements: ['operator.provision'],
  },
];

export function buildMenu(api: OperatorApi = realApi): StaticMenuProvider {
  const root = new MenuStructure('root', 'root');
  root.children = pages(api).map((page) => {
    const item = new MenuStructure(page.id, page.name);
    item.icon = page.icon;
    item.content = page.content;
    item.requirements = page.requirements;
    if (page.isDefault) item.isDefault = true;
    return item;
  });
  return new StaticMenuProvider(root);
}

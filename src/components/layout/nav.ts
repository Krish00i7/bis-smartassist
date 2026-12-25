import { APP_NAME } from '../../lib/brand';
import {
  BadgeCheck,
  BookMarked,
  Database,
  Factory,
  GitCompareArrows,
  Landmark,
  LayoutDashboard,
  LibraryBig,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

export type DataStatusTone = 'live' | 'limited' | 'neutral';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  /** Show this item only when profiles.role is admin. The server must still enforce access. */
  adminOnly?: boolean;
  /** Accurate data status for this module, shown in the top bar. */
  dataStatus?: string;
  statusTone?: DataStatusTone;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      {
        to: '/app',
        label: 'Dashboard',
        icon: LayoutDashboard,
        end: true,
        dataStatus: 'Overview · live workspace data',
        statusTone: 'live',
      },
      {
        to: '/app/assistant',
        label: 'AI Assistant',
        icon: Sparkles,
        dataStatus: 'Guides, sources + catalogue records',
        statusTone: 'live',
      },
      {
        to: '/app/standards',
        label: 'Standards Search',
        icon: LibraryBig,
        dataStatus: 'Limited verified catalogue',
        statusTone: 'limited',
      },
      {
        to: '/app/compare',
        label: 'Compare Standards',
        icon: GitCompareArrows,
        dataStatus: 'Limited verified catalogue',
        statusTone: 'limited',
      },
    ],
  },
  {
    label: 'Guidance',
    items: [
      {
        to: '/app/certification',
        label: 'Certification Guidance',
        icon: BadgeCheck,
        dataStatus: 'Rule-based + limited catalogue',
        statusTone: 'limited',
      },
      {
        to: '/app/guides',
        label: 'Industry Guides',
        icon: Factory,
        dataStatus: 'Live guides + limited catalogue',
        statusTone: 'limited',
      },
      {
        to: '/app/services',
        label: 'BIS Services',
        icon: Landmark,
        dataStatus: 'Official service directory',
        statusTone: 'live',
      },
    ],
  },
  {
    label: 'Account',
    items: [
      {
        to: '/app/settings',
        label: 'Profile & Settings',
        icon: Settings,
        dataStatus: 'Account · Supabase Auth',
        statusTone: 'live',
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      {
        to: '/app/admin/knowledge',
        label: 'Knowledge Base',
        icon: Database,
        adminOnly: true,
        dataStatus: 'Admin · knowledge base',
        statusTone: 'live',
      },
      {
        to: '/app/admin/standards',
        label: 'Standards Catalogue',
        icon: BookMarked,
        adminOnly: true,
        dataStatus: 'Admin · live catalogue database',
        statusTone: 'live',
      },
    ],
  },
];

export interface RouteMeta {
  section: string;
  title: string;
  dataStatus: string;
  statusTone: DataStatusTone;
}

const EXPLICIT_ROUTES: { match: (pathname: string) => boolean; meta: RouteMeta }[] = [
  {
    match: (pathname) => pathname === '/app' || pathname === '/app/',
    meta: {
      section: 'Workspace',
      title: 'Dashboard',
      dataStatus: 'Overview · live workspace data',
      statusTone: 'live',
    },
  },
  {
    match: (pathname) => /^\/app\/standards\/[^/]+\/?$/.test(pathname),
    meta: {
      section: 'Workspace',
      title: 'Standard details',
      dataStatus: 'Limited verified catalogue',
      statusTone: 'limited',
    },
  },
];

/** Breadcrumb label and accurate module data status for the top bar. */
export function getRouteMeta(pathname: string): RouteMeta {
  for (const route of EXPLICIT_ROUTES) {
    if (route.match(pathname)) return route.meta;
  }

  const matches = NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => ({ item, group: group.label })),
  )
    .filter(({ item }) => pathname === item.to || (!item.end && pathname.startsWith(`${item.to}/`)))
    .sort((a, b) => b.item.to.length - a.item.to.length);

  const found = matches[0];
  if (found) {
    return {
      section: found.group,
      title: found.item.label,
      dataStatus: found.item.dataStatus ?? 'Module data varies',
      statusTone: found.item.statusTone ?? 'neutral',
    };
  }
  return {
    section: 'Workspace',
    title: APP_NAME,
    dataStatus: 'Live workspace',
    statusTone: 'neutral',
  };
}

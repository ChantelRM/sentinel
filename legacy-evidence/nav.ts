export type Tab = 'home' | 'incidents' | 'verify' | 'profile';
export type IncTab = 'overview' | 'evidence' | 'timeline';
export type StatusFilter = 'all' | 'active' | 'pending' | 'closed' | 'attention';

export interface ListFilter {
  status: StatusFilter;
  severities: string[];
  types: string[];
  query: string;
}

export type SheetState =
  | { k: 'notif' }
  | { k: 'activity' }
  | { k: 'filter' }
  | { k: 'queue' }
  | { k: 'wallet' }
  | { k: 'register'; evidenceId: string }
  | { k: 'transfer'; mode: 'request'; evidenceId: string }
  | { k: 'transfer'; mode: 'accept' | 'reject' | 'cancel'; transferId: string }
  | { k: 'org' }
  | { k: 'role' }
  | { k: 'settings' }
  | { k: 'signout' }
  | { k: 'planned'; title: string; lead: string; items: string[] }
  | null;

export interface Nav {
  online: boolean;
  setOnline: (v: boolean) => void;
  openIncident: (id: string, tab?: IncTab) => void;
  goTab: (t: Tab) => void;
  openCreate: () => void;
  openAddEvidence: (incidentId?: string) => void;
  openTransfers: (tab?: 'incoming' | 'outgoing' | 'history') => void;
  openAccessibility: () => void;
  openSheet: (s: SheetState) => void;
  toast: (s: string) => void;
  /** Retry the failed upload for this evidence id. */
  retry: (entityId: string) => void;
}

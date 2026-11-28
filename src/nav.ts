export type Tab = 'home' | 'firearms' | 'handovers' | 'inspections' | 'audit' | 'verify' | 'agent' | 'chain' | 'profile';
export type FirearmTab = 'overview' | 'custody' | 'inspections' | 'documents' | 'audit';

export type SheetState =
  | { k: 'notif' }
  | { k: 'activity' }
  | { k: 'wallet' }
  | { k: 'org' }
  | { k: 'role' }
  | { k: 'settings' }
  | { k: 'signout' }
  | { k: 'user' }
  | { k: 'handover'; mode: 'request'; firearmId?: string }
  | { k: 'handover'; mode: 'accept' | 'reject' | 'cancel'; id: string }
  | { k: 'addDoc'; firearmId: string }
  | { k: 'inspect'; firearmId?: string }
  | { k: 'inspection'; id: string }
  | { k: 'commit'; docId: string }
  | null;

export interface Nav {
  online: boolean;
  setOnline: (v: boolean) => void;
  /** Phone shows the bottom tabs. Wider layouts show a side navigation and screens need no back button. */
  wide: boolean;
  openFirearm: (id: string, tab?: FirearmTab) => void;
  goTab: (t: Tab) => void;
  openRegister: () => void;
  openAccessibility: () => void;
  openSheet: (s: SheetState) => void;
  toast: (s: string) => void;
  /** Called after any change to the records so every screen redraws. */
  changed: () => void;
}

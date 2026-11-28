import { Icon, type IconName } from './icons';
import { Logo } from './logos';
import { ME, PEOPLE, incomingTransfers } from './data';
import { summary } from './queue';
import type { Nav, Tab } from './nav';

/** Side navigation for tablet (rail) and desktop (full sidebar). The phone keeps its bottom tab bar. */
export function SideNav({ tab, tabs, nav }: { tab: Tab; tabs: { k: Tab; label: string; icon: IconName }[]; nav: Nav }) {
  const sum = summary();
  const me = PEOPLE[ME];
  const incoming = incomingTransfers().length;
  const label = sum.attention ? `${sum.attention} need attention` : sum.active ? `Syncing ${sum.active}` : 'All synced';
  const tone = sum.attention ? 'red' : sum.active ? 'steel' : 'sage';
  return (
    <aside className="sidenav" aria-label="Sentinel">
      <div className="side-brand">
        <Logo size={30} />
        <div className="brand"><b>SENTINEL</b><small>Incident Integrity System</small></div>
      </div>
      <button className="side-new" aria-label="New incident" onClick={() => nav.openCreate()}><Icon name="plus" size={20} /><span>New incident</span></button>
      <nav className="side-links" aria-label="Main">
        {tabs.map((t) => (
          <button key={t.k} title={t.label} aria-label={t.label} className={`side-item${tab === t.k ? ' on' : ''}`} aria-current={tab === t.k ? 'page' : undefined} onClick={() => nav.goTab(t.k)}>
            <Icon name={t.icon} size={22} /><span>{t.label}</span>
          </button>
        ))}
        <button className="side-item" title="Transfers" aria-label={incoming ? `Transfers, ${incoming} waiting for you` : 'Transfers'} onClick={() => nav.openTransfers(incoming ? 'incoming' : 'outgoing')}>
          <Icon name="transfer" size={22} /><span>Transfers</span>{incoming > 0 && <em className="side-badge" aria-label={`${incoming} waiting for you`}>{incoming}</em>}
        </button>
        <button className="side-item" title="Accessibility" aria-label="Accessibility" onClick={nav.openAccessibility}><Icon name="access" size={22} /><span>Accessibility</span></button>
      </nav>
      <div className="side-foot">
        <button className={`side-sync t-${tone}`} aria-label={`Sync status: ${label}`} onClick={() => nav.openSheet({ k: 'queue' })}>
          <Icon name={sum.attention ? 'alert' : sum.active ? 'refresh' : 'check'} size={16} className={sum.active && !sum.attention ? 'spin' : undefined} /><span>{label}</span>
        </button>
        <button className={`conn${nav.online ? '' : ' off'}`} aria-label={nav.online ? 'Online. Tap to simulate offline mode' : 'Offline. Tap to go back online'} onClick={() => nav.setOnline(!nav.online)}>
          <Icon name={nav.online ? 'wifi' : 'wifiOff'} size={14} /><span>{nav.online ? 'Online' : 'Offline'}</span>
        </button>
        <div className="side-user"><span className="avatar">{me.initials}</span><span><b>{me.name}</b><small>{me.role}</small></span></div>
      </div>
    </aside>
  );
}

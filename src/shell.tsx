import { Icon, type IconName } from './icons';
import { Logo } from './logos';
import { me, incomingHandovers } from './data';
import type { Nav, Tab } from './nav';

export const SIDE_TABS: { k: Tab; label: string; icon: IconName }[] = [
  { k: 'home', label: 'Home', icon: 'home' },
  { k: 'firearms', label: 'Firearms', icon: 'gun' },
  { k: 'handovers', label: 'Handovers', icon: 'transfer' },
  { k: 'inspections', label: 'Inspections', icon: 'clipboard' },
  { k: 'audit', label: 'Audit history', icon: 'history' },
  { k: 'verify', label: 'Verify record', icon: 'shieldCheck' },
  { k: 'agent', label: 'Operations Agent', icon: 'spark' },
  { k: 'chain', label: 'Solana status', icon: 'link' },
  { k: 'profile', label: 'Profile', icon: 'user' },
];

/** Side navigation for tablet (rail) and desktop (full sidebar). The phone keeps its bottom tab bar. */
export function SideNav({ tab, nav, netLabel }: { tab: Tab; nav: Nav; netLabel: string }) {
  const user = me();
  const incoming = incomingHandovers().length;
  return (
    <aside className="sidenav" aria-label="Sentinel">
      <button className="side-brand" onClick={() => nav.goTab('home')} aria-label="Sentinel, go to Home">
        <Logo size={30} />
        <div className="brand"><b>SENTINEL</b><small>Firearm accountability</small></div>
      </button>
      <button className="side-new" aria-label="Register firearm" onClick={() => nav.openRegister()}><Icon name="plus" size={20} /><span>Register firearm</span></button>
      <nav className="side-links" aria-label="Main">
        {SIDE_TABS.map((t) => (
          <button key={t.k} aria-label={t.k === 'handovers' && incoming ? `${t.label}, ${incoming} waiting for you` : t.label}
            className={`side-item${tab === t.k ? ' on' : ''}`} aria-current={tab === t.k ? 'page' : undefined} onClick={() => nav.goTab(t.k)}>
            <Icon name={t.icon} size={22} /><span>{t.label}</span>
            {t.k === 'handovers' && incoming > 0 && <em className="side-badge">{incoming}</em>}
          </button>
        ))}
        <button className="side-item" aria-label="Accessibility" onClick={nav.openAccessibility}><Icon name="access" size={22} /><span>Accessibility</span></button>
      </nav>
      <div className="side-foot">
        <button className="side-sync t-steel" aria-label={`Network: ${netLabel}`} onClick={() => nav.goTab('chain')}><Icon name="link" size={16} /><span>{netLabel}</span></button>
        <button className={`conn${nav.online ? '' : ' off'}`} aria-label={nav.online ? 'Online. Tap to simulate offline mode' : 'Offline. Tap to go back online'} onClick={() => nav.setOnline(!nav.online)}>
          <Icon name={nav.online ? 'wifi' : 'wifiOff'} size={14} /><span>{nav.online ? 'Online' : 'Offline'}</span>
        </button>
        <button className="side-user" onClick={() => nav.openSheet({ k: 'user' })} aria-label={`Signed in as ${user.name}. Switch demo user`}>
          <span className="avatar">{user.initials}</span><span><b>{user.name}</b><small>{user.role}</small></span>
        </button>
      </div>
    </aside>
  );
}

import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, LayoutGrid, LogOut, Plus, Ticket } from 'lucide-react';
import type { WorkingEvent } from '../../../shared/event';
import { errorMessage, useRemote, write, type Organization } from '../api';
import { Button, Empty, Mark, Notice, Pending, Unavailable } from '../components/ui';
import { dateLabel, dayParts } from '../dates';

type Summary = {
  totalEvents: number; publishedEvents: number; totalRegistrations: number; activeEvents: number; upcomingEvents: number; pastEvents: number;
  recentEvents: WorkingEvent[];
  recentRegistrations: { id: string; name: string; createdAt: string; event: { id: string; title: string } }[];
};

export function Studio({ organization, onLogout }: { organization: Organization; onLogout: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    try { await write('/auth/logout', 'POST'); onLogout(); navigate('/login'); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  const name = organization.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <div className="studio" data-ui>
    <header className="studio-masthead">
      <Link to="/dashboard" className="studio-brand" aria-label="EventFlow overview"><Mark/></Link>
      <nav aria-label="Workspace">
        <NavLink to="/dashboard" end><LayoutGrid size={17}/>Overview</NavLink>
        <NavLink to="/dashboard/events"><CalendarDays size={17}/>Events</NavLink>
      </nav>
      <div className="studio-account">
        <div className="workspace-name">{organization.logoUrl ? <img src={organization.logoUrl} alt=""/> : <span className="workspace-avatar">{name}</span>}<span><strong>{organization.name}</strong><small>Organizer workspace</small></span></div>
        <button type="button" className="signout" aria-label="Sign out" disabled={busy} onClick={logout}><LogOut size={17}/><span>Sign out</span></button>
      </div>
    </header>
    <div className="studio-body">
      <header className="studio-top"><span>{location.pathname === '/dashboard' ? 'Workspace / Overview' : 'Workspace / Events'}</span><span className="today">{dateLabel(new Date().toISOString())}</span></header>
      <main className="studio-main"><Notice>{error}</Notice><Outlet context={organization}/></main>
    </div>
  </div>;
}

export function Status({ event }: { event: Pick<WorkingEvent, 'status' | 'registrationOpen'> }) {
  const state = event.status === 'published' && !event.registrationOpen ? 'closed' : event.status;
  return <span className={`state state-${state}`}>{state === 'closed' ? 'Registration closed' : state[0].toUpperCase() + state.slice(1)}</span>;
}

function ListRows({ events }: { events: WorkingEvent[] }) {
  return <div className="event-list">{events.map(event => {
    const date = event.startsAt ? dayParts(event.startsAt, event.timezone) : null;
    return <Link to={`/dashboard/events/${event.id}/edit`} className="event-row" key={event.id}>
      <div className="date-tile">{date ? <><strong>{date.day}</strong><small>{date.month}</small></> : <CalendarDays size={20}/>}</div>
      <div className="event-row-title"><strong>{event.title}</strong><small>{[event.category, event.venue].filter(Boolean).join(' · ') || 'Event details in progress'}</small></div>
      <Status event={event}/>
      <span className="row-count">{event.reservedCount} registered</span>
      <ArrowUpRight size={17} aria-hidden="true" className="row-arrow"/>
    </Link>;
  })}</div>;
}

export function Overview() {
  const remote = useRemote<Summary>('/dashboard/summary');
  if (remote.loading && !remote.data) return <Pending label="Loading workspace…"/>;
  if (remote.error || !remote.data) return <Unavailable error={remote.error} retry={remote.refresh}/>;
  const data = remote.data;
  const now = Date.now();
  const highlighted = data.recentEvents.filter(event => event.status === 'published' && event.startsAt && Date.parse(event.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!))[0];
  const featured = highlighted ?? data.recentEvents[0];
  return <>
    <div className="page-heading"><div><h1>Overview</h1><p className="muted">Your events and registrations at a glance.</p></div>
      <Button asChild><Link to="/dashboard/events/new"><Plus size={17}/>New event</Link></Button></div>
    <div className="overview-program">
      <section className="program-feature">
        {featured?.bannerUrl ? <div className="program-image"><img src={featured.bannerUrl} alt=""/></div> : <div className="program-ticket" aria-hidden="true"><Ticket/><ArrowDownRight/></div>}
        <div className="program-copy">
          <p className="program-label">{highlighted ? 'Coming up' : featured ? 'Recent event' : 'Event program'}</p>
          <h2>{featured?.title ?? 'Your first event'}</h2>
          <p>{featured ? [featured.startsAt ? dateLabel(featured.startsAt, featured.timezone) : '', featured.venue].filter(Boolean).join(' · ') || 'Complete the event details when you’re ready.' : 'Set the date, build the page and open registration.'}</p>
          <Button variant="secondary" asChild><Link to={featured ? `/dashboard/events/${featured.id}/edit` : '/dashboard/events/new'}>{featured ? 'Manage event' : 'Create event'}<ArrowUpRight size={16}/></Link></Button>
        </div>
      </section>
      <section className="program-metrics" aria-label="Event summary">
        <h2>Event summary</h2>
        <div><span>Total events</span><strong>{data.totalEvents}</strong></div>
        <div><span>Published</span><strong>{data.publishedEvents}</strong></div>
        <div><span>Registrations</span><strong>{data.totalRegistrations}</strong></div>
        <div className="metric-period"><span>{data.activeEvents} active</span><span>{data.upcomingEvents} upcoming</span><span>{data.pastEvents} past</span></div>
      </section>
    </div>
    <div className="overview-bottom">
      <section className="surface"><div className="section-head"><h2>Events</h2><Link className="text-link" to="/dashboard/events">All events <ArrowRight size={15}/></Link></div>
        {data.recentEvents.length ? <ListRows events={data.recentEvents}/> : <Empty title="No events yet" description="Your drafts and published events will appear here."/>}
      </section>
      <section className="surface"><div className="section-head"><h2>Recent registrations</h2></div>
        {data.recentRegistrations.length ? <div className="activity">{data.recentRegistrations.map(item => <Link key={item.id} to={`/dashboard/events/${item.event.id}/participants`}>
          <strong>{item.name}</strong><small>{item.event.title} · {dateLabel(item.createdAt)}</small>
        </Link>)}</div> : <p className="section-empty">New attendees will appear here as they register.</p>}
      </section>
    </div>
  </>;
}

export function EventList() {
  const remote = useRemote<WorkingEvent[]>('/events');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  if (remote.loading && !remote.data) return <Pending label="Loading events…"/>;
  if (remote.error || !remote.data) return <Unavailable error={remote.error} retry={remote.refresh}/>;
  const events = remote.data.filter(event => (filter === 'all' || event.status === filter) &&
    [event.title, event.venue, event.category].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="page-heading"><div><h1>Events</h1><p className="muted">Manage drafts, published pages and registrations.</p></div><Button asChild><Link to="/dashboard/events/new"><Plus size={17}/>New event</Link></Button></div>
    <section className="surface">
      <div className="list-toolbar"><label>Search events<input type="search" placeholder="Event name, category or venue" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <label>Status<select value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="unpublished">Unpublished</option><option value="cancelled">Cancelled</option></select></label>
      </div>
      {events.length ? <ListRows events={events}/> : <Empty title={remote.data.length ? 'No matching events' : 'No events yet'} description={remote.data.length ? 'Try another search or status.' : 'Create an event to start building its page.'}/>}
    </section>
  </>;
}

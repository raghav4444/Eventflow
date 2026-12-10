import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, LayoutTemplate, ListChecks, Users } from 'lucide-react';
import { useRemote, type Organization } from '../api';
import { Mark } from '../components/ui';
import './home.css';

const views = [
  { label: 'Design the page', icon: LayoutTemplate },
  { label: 'Set up registration', icon: ListChecks },
  { label: 'Manage guests', icon: Users },
];
const guests = [
  { name: 'Ari Vale', ticket: 'Studio' },
  { name: 'Kim Reed', ticket: 'Student' },
  { name: 'Luca Fern', ticket: 'Studio' },
];

function WorkspaceDemo() {
  const [view, setView] = useState(0);
  const [section, setSection] = useState('About');
  const [required, setRequired] = useState(false);
  const [ticket, setTicket] = useState('All tickets');
  const filtered = guests.filter(guest => ticket === 'All tickets' || guest.ticket === ticket);
  return <section className="ef-demo" aria-label="Interactive workspace demo">
    <header><strong>Fieldwork Studio</strong><small>Fictional data</small></header>
    <div className="ef-switch" role="group" aria-label="Workspace views">
      {views.map(({label, icon: Icon}, index) => <button key={label} type="button" aria-pressed={view === index} onClick={() => setView(index)}><Icon size={16} aria-hidden="true"/>{label}</button>)}
    </div>
    <div className="ef-canvas">
      {view === 0 && <>
        <label>Page section<select value={section} onChange={e => setSection(e.target.value)}><option>About</option><option>Schedule</option></select></label>
        <article className="ef-poster">
          <img src="/common-ground-print.webp" alt=""/>
          <div><small>18 SEPTEMBER · EAST HALL</small><h2>Field Notes</h2>
            {section === 'About' ? <p>A hands-on print workshop. Ink a plate, pull a proof and take your edition home.</p> :
              <dl><div><dt>10:00</dt><dd>Meet the press</dd></div><div><dt>11:00</dt><dd>Pull your first proof</dd></div></dl>}
          </div>
        </article>
      </>}
      {view === 1 && <>
        <h2>Registration form</h2>
        <label className="ef-toggle"><input type="checkbox" checked={required} onChange={e => setRequired(e.target.checked)}/>Require a workshop preference</label>
        <div className="ef-sheet"><small>Guest form preview</small><h3>Reserve a seat</h3>
          <label>Workshop preference · {required ? 'Required' : 'Optional'}<select required={required} defaultValue=""><option value="">Choose a session</option><option>Letterpress</option><option>Screen printing</option></select></label>
        </div>
      </>}
      {view === 2 && <>
        <h2>Participants</h2>
        <label>Ticket category<select value={ticket} onChange={e => setTicket(e.target.value)}><option>All tickets</option><option>Studio</option><option>Student</option></select></label>
        <table><caption aria-live="polite">{filtered.length} sample {filtered.length === 1 ? 'guest' : 'guests'}</caption><thead><tr><th>Name</th><th>Ticket</th></tr></thead><tbody>{filtered.map(guest => <tr key={guest.name}><td>{guest.name}</td><td>{guest.ticket}</td></tr>)}</tbody></table>
      </>}
    </div>
  </section>;
}

function PublishDemo() {
  const [draft, setDraft] = useState('10:30');
  const [published, setPublished] = useState('10:00');
  return <section className="ef-publish">
    <div><h2>From draft to doors open.</h2><p>Change the arrival time in the organizer draft. Publish the demo to see exactly when guests see the edit.</p></div>
    <div className="ef-proof">
      <div className="ef-editor"><small>Organizer draft</small><label>Doors open<select value={draft} onChange={e => setDraft(e.target.value)}>{['09:30','10:00','10:30','11:00'].map(time => <option key={time}>{time}</option>)}</select></label>
      <button className="button button-primary" disabled={draft === published} onClick={() => setPublished(draft)}>{draft === published ? 'Up to date' : 'Publish demo'}</button></div>
      <div className="ef-ticket"><small>Guest page preview</small><h3>Field Notes</h3><p>18 September · East Hall</p><strong aria-live="polite">Doors open at {published}</strong></div>
    </div>
  </section>;
}

export function Home() {
  const session = useRemote<Organization>('/auth/me');
  const destination = session.data ? '/dashboard' : '/signup';
  const action = session.data ? 'Dashboard' : 'Create workspace';
  return <main className="public-home">
    <header className="ef-header"><Mark/>{!session.data && <Link className="text-link" to="/login">Sign in <ArrowRight size={15}/></Link>}</header>
    <div className="ef-hero">
      <div className="ef-intro"><h1>Your events.<br/>Your box office.</h1><p>Design the page your guests see, shape the registration form and keep the door list in the same workspace.</p>
      <Link className="button button-primary" to={destination}>{action}<ArrowRight size={16}/></Link></div>
      <WorkspaceDemo/>
    </div>
    <PublishDemo/>
    <section className="ef-lifecycle" aria-labelledby="ef-how">
      <h2 id="ef-how">How it works</h2>
      <ol>
        <li><CalendarDays aria-hidden="true"/><h3>Set up the event</h3><p>Give guests a date, a time zone and a place to meet.</p></li>
        <li><LayoutTemplate aria-hidden="true"/><h3>Build the page and form</h3><p>Add the schedule and choose which questions guests must answer.</p></li>
        <li><ArrowRight aria-hidden="true"/><h3>Publish and share</h3><p>Preview the guest page, publish it and share the event link.</p></li>
        <li><Users aria-hidden="true"/><h3>Manage registration</h3><p>Review reservations by ticket category and prepare the door list.</p></li>
      </ol>
    </section>
    <section className="ef-operations" aria-labelledby="ef-after">
      <div><h2 id="ef-after">After you publish</h2>
        <p>Keep the event page available as plans change. Adjust free-ticket limits, close registration or prepare a guest list for the door team.</p>
      </div>
      <figure><figcaption><strong>Field Notes</strong><span>Example organizer summary</span></figcaption>
        <dl>
          <div><dt>Free studio tickets</dt><dd>18 of 24 reserved<meter aria-label="Example studio tickets reserved" min="0" max="24" value="18"/></dd></div>
          <div><dt>Guest access</dt><dd>Registration closed<small>The published page is still visible.</small></dd></div>
          <div><dt>Door list</dt><dd>Studio ticket holders<small>Filter Participants by ticket category, then export matching rows to CSV.</small></dd></div>
        </dl>
      </figure>
    </section>
    <footer className="ef-footer"><CalendarDays aria-hidden="true"/><h2>Plan your next event.</h2><Link className="button button-secondary" to={destination}>{action}<ArrowRight size={16}/></Link></footer>
  </main>;
}

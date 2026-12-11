import { Fragment, Suspense, lazy, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, Check, MapPin, Ticket } from 'lucide-react';
import { sectionLabels, type Answer, type Field, type PublicEvent, type Section } from '../../../shared/event';
import { ApiError, errorMessage, useRemote, write } from '../api';
import { ProgramNavigation, programAnchor } from '../components/ProgramNavigation';
import { Button, Mark, Notice, Pending, Unavailable } from '../components/ui';
import { dateLabel, dayParts } from '../dates';

const ProgramMotion = lazy(() => import('../components/ProgramMotion'));

type Mode = 'public' | 'preview' | 'mini';
const availability = {
  early: 'Registration opens soon.', closed: 'Registration is closed.',
  soldOut: 'All tickets have been reserved.', cancelled: 'This event has been cancelled.',
};

function useTheme(event: PublicEvent) {
  function ink(hex: string) {
    const rgb = hex.slice(1).match(/.{2}/g)?.map(part => {
      const value = parseInt(part, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    if (!rgb) return '#181a14';
    const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    return luminance > 0.179 ? '#000000' : '#ffffff';
  }
  return {
    '--event-paper': event.page.theme.background,
    '--event-ink': ink(event.page.theme.background),
    '--event-primary': event.page.theme.primary,
    '--event-on-primary': ink(event.page.theme.primary),
    '--event-display': { editorial: '"Instrument Serif", Georgia, serif', modern: 'inherit', classic: 'Georgia, serif' }[event.page.theme.font],
  } as CSSProperties;
}

function EventFacts({ event }: { event: PublicEvent }) {
  return <div className="event-meta">
    <div className="event-fact"><CalendarDays size={18} aria-hidden="true"/>
      <span><small>When</small>{event.startsAt
        ? <time dateTime={event.startsAt}>{dateLabel(event.startsAt, event.timezone, true)}</time>
        : <strong>Date to be announced</strong>}</span>
    </div>
    {(event.venue || event.venueMode === 'online') && <div className="event-fact"><MapPin size={18} aria-hidden="true"/>
      <span><small>Where</small><strong>{[event.venueMode === 'online' ? 'Online' : '', event.venue].filter(Boolean).join(' · ')}</strong></span>
    </div>}
  </div>;
}

function Hero({ section, event, primary, mode }: { section?: Section; event: PublicEvent; primary: boolean; mode: Mode }) {
  const Heading = primary ? 'h1' : 'h2';
  const image = section?.imageUrl || event.bannerUrl;
  const canRegister = event.registration === 'open' && mode !== 'mini';
  const editorial = primary && mode === 'public';
  const category = event.category && <p className="event-category" data-reveal>{event.category}</p>;
  const date = event.startsAt ? dayParts(event.startsAt, event.timezone) : null;
  return <section className={`event-hero ${image ? 'event-hero-image' : ''} ${editorial ? 'event-hero-editorial' : ''}`}>
    <div className="event-hero-copy">
      {event.logoUrl && <img className="event-identity" src={event.logoUrl} alt=""/>}
      {editorial && category}
      <Heading data-reveal>{section?.title || event.title}</Heading>
      {!editorial && category}
      {(section?.body || event.description) && <p className="event-intro" data-reveal>{section?.body || event.description}</p>}
    </div>
    {image && <div className="event-cover-frame">
      <div className="event-cover-entrance" data-reveal="photo"><img className="event-cover" src={image} alt=""
        data-cover-motion={primary && mode === 'public' ? '' : undefined} fetchPriority={primary && mode === 'public' ? 'high' : undefined}/></div>
    </div>}
    {primary && <div className="event-admission">
      <div className="event-admission-main" data-reveal>
        {date && <span className="admission-date" aria-hidden="true"><strong>{date.day}</strong><small>{date.month}</small></span>}
        <EventFacts event={event}/>
      </div>
      {canRegister && <div className="event-admission-tail">
        <Button asChild className="event-action"><a href="#event-registration">Get a free ticket <ArrowDown size={17}/></a></Button>
      </div>}
      {editorial && !canRegister && event.registration !== 'open' && <p className="event-admission-status">{availability[event.registration]}</p>}
    </div>}
  </section>;
}

function ContentSection({ section, event }: { section: Section; event: PublicEvent }) {
  const title = section.title || sectionLabels[section.type];
  const body = section.body || (section.type === 'about' ? event.description : section.type === 'venue' ? event.venue : '');
  return <section className={`event-section event-section-${section.type}`} id={programAnchor(section)} tabIndex={-1}>
    <h2 data-reveal>{title}</h2>
    <div className="event-section-content">
      {body && <p data-reveal>{body}</p>}
      {section.imageUrl && <img className="section-photo" data-reveal="photo" src={section.imageUrl} alt="" loading="lazy"/>}
      {section.type === 'contact' && (event.contactEmail || event.contactPhone) && <address data-reveal>
        {event.contactEmail && <a href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>}
        {event.contactPhone && <a href={`tel:${event.contactPhone}`}>{event.contactPhone}</a>}
      </address>}
      {section.items.length > 0 && <div className="event-agenda" data-reveal>{section.items.map((item, index) => section.type === 'faqs'
        ? <details key={index}><summary>{item.title}</summary><p>{item.detail}</p></details>
        : <div className="agenda-row" key={index}><h3>{item.title}</h3>{item.detail && <p>{item.detail}</p>}</div>)}</div>}
    </div>
  </section>;
}

function InputField({ field, value, change, issue }: { field: Field; value: Answer | undefined; change: (answer: Answer) => void; issue?: string }) {
  const label = <span>{field.label}{field.required && <span aria-hidden="true"> *</span>}</span>;
  const props = { id: field.key, 'aria-invalid': Boolean(issue), 'aria-describedby': issue ? `issue-${field.key}` : undefined };
  if (field.type === 'checkbox' || field.type === 'radio') {
    const checked = Array.isArray(value) ? value : [];
    return <fieldset {...props} className="answer-options"><legend>{label}</legend>
      {field.options.map(option => <label className="check" key={option}><input name={field.key} type={field.type}
        required={field.required && field.type === 'radio'} checked={field.type === 'radio' ? value === option : checked.includes(option)}
        onChange={e => change(field.type === 'radio' ? option : e.target.checked ? [...checked, option] : checked.filter(item => item !== option))}/>{option}</label>)}
      {issue && <span className="answer-error" id={`issue-${field.key}`}>{issue}</span>}
    </fieldset>;
  }
  const string = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const common = { ...props, required: field.required, value: string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => change(e.target.value) };
  return <label>{label}
    {field.type === 'dropdown' ? <select {...common}><option value="">Choose an option</option>{field.options.map(option => <option key={option}>{option}</option>)}</select>
      : field.type === 'long' ? <textarea {...common} rows={4} maxLength={4000}/>
        : <input {...common} maxLength={field.type === 'short' ? 250 : field.type === 'phone' ? 30 : 254}
          type={field.type === 'short' ? 'text' : field.type === 'phone' ? 'tel' : field.type}
          step={field.type === 'number' ? 'any' : undefined}/>}
    {issue && <span className="answer-error" id={`issue-${field.key}`}>{issue}</span>}
  </label>;
}

function RegistrationForm({ event, mode }: { event: PublicEvent; mode: Mode }) {
  const [selection, setSelection] = useState(event.tickets.find(ticket => ticket.remaining > 0)?.id ?? '');
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [error, setError] = useState('');
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  if (event.registration !== 'open') return <section className="registration-panel" id="event-registration" tabIndex={-1}><div><h2>Registration</h2><p>{availability[event.registration]}
    {event.registration === 'early' && event.registrationStarts ? ` ${dateLabel(event.registrationStarts, event.timezone, true)}.` : ''}</p></div></section>;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mode !== 'public') return;
    setError(''); setIssues({}); setBusy(true);
    try {
      const result = await write<{ token: string }>(`/public/events/${event.slug}/register`, 'POST', { ticketId: selection, answers });
      navigate(`/registration/${result.token}`, { replace: true });
    } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiError) setIssues(Object.fromEntries(error.issues.filter(issue => issue.path[0] === 'answers').map(issue => [String(issue.path[1]), issue.message])));
    } finally { setBusy(false); }
  }
  const selectedTicket = event.tickets.find(ticket => ticket.id === selection);
  return <section className="registration-panel" id="event-registration" tabIndex={-1}>
    <div className="registration-heading">
      <h2 data-reveal>Reserve your place.</h2>
      <p data-reveal>{mode === 'preview' ? 'This is a private preview of the registration form.' : 'Choose a free ticket and enter your details.'}</p>
      {event.registrationEnds && <p>Registration closes {dateLabel(event.registrationEnds, event.timezone, true)}.</p>}
      <div className="registration-pass">
        {event.bannerUrl && <img src={event.bannerUrl} alt="" loading="lazy"/>}
        <div className="registration-pass-body">
          <strong>{event.title}</strong>
          <EventFacts event={event}/>
        </div>
        {selectedTicket && <div className="registration-pass-stub" aria-live="polite">
          <Ticket size={21} aria-hidden="true"/><span>{selectedTicket.name}</span><strong>Free</strong>
        </div>}
      </div>
    </div>
    <form className="box-office-form" onSubmit={submit}>
      <fieldset className="ticket-choices"><legend>Ticket category</legend>
        {event.tickets.map(ticket => <label className="ticket-choice" key={ticket.id}>
          <input type="radio" name="ticket" value={ticket.id} checked={selection === ticket.id} disabled={ticket.remaining <= 0} onChange={() => setSelection(ticket.id)} required/>
          <span><strong>{ticket.name}</strong><small>{ticket.remaining > 0 ? `${ticket.remaining} remaining` : 'Sold out'}</small></span><span>Free</span>
        </label>)}
        {!event.tickets.length && <p>Add a ticket category to enable registration.</p>}
      </fieldset>
      <div className="attendee-fields" role="group" aria-label="Attendee details">
        <h3>Attendee details</h3>
        {event.fields.map(field => <InputField key={field.key} field={field} value={answers[field.key]} issue={issues[field.key]}
          change={value => setAnswers(current => ({ ...current, [field.key]: value }))}/>)}
      </div>
      <Notice>{error}</Notice>
      <Button className="event-action" disabled={mode !== 'public' || busy || !selection}>{busy ? 'Reserving…' : 'Confirm registration'}<ArrowRight size={17}/></Button>
    </form>
  </section>;
}

export function EventPage({ event, mode }: { event: PublicEvent; mode: Mode }) {
  const theme = useTheme(event);
  const paper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode !== 'public' || !window.location.hash) return;
    const anchor = document.getElementById(window.location.hash.slice(1));
    if (anchor && paper.current?.contains(anchor)) anchor.scrollIntoView();
  }, [mode, event.slug]);
  useEffect(() => {
    if (mode !== 'public' || !paper.current || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.classList.add('event-revealed');
      }
    });
    for (const element of paper.current.querySelectorAll('[data-reveal]:not(:empty), img[data-reveal]')) observer.observe(element);
    return () => observer.disconnect();
  }, [mode, event.slug]);
  const firstHero = event.page.sections.find(section => section.type === 'hero');
  const chapters = event.page.sections.filter(section => section.type !== 'hero');
  const navigation = mode === 'public' && (chapters.length > 0 || event.registration === 'open')
    ? <ProgramNavigation sections={chapters} registrationOpen={event.registration === 'open'}/>
    : null;
  const header = mode === 'public' && <header className="public-top"><Link to="/" aria-label="EventFlow home"><Mark/></Link><span>{event.venueMode === 'online' ? 'Online event' : 'Event program'}</span></header>;
  return <div className={`event-paper event-paper-${mode}`} style={theme} ref={paper} id={mode === 'public' ? 'event-top' : undefined}>
    {header}
    {event.registration === 'cancelled' && <p className="public-notice" role="status">{availability.cancelled}</p>}
    {mode === 'public' && <Suspense fallback={null}><ProgramMotion paper={paper}/></Suspense>}
    {!firstHero && <><Hero event={event} primary mode={mode}/>{navigation}</>}
    {event.page.sections.map(section => section.type === 'hero' ? <Fragment key={section.id}>
      <Hero section={section} event={event} primary={section.id === firstHero?.id} mode={mode}/>
      {section.id === firstHero?.id && navigation}
    </Fragment> : <ContentSection key={section.id} section={section} event={event}/>)}
    {mode !== 'mini' && <RegistrationForm event={event} mode={mode}/>}
    {mode === 'public' && <footer className="public-footer"><span>{event.title}</span><Link to="/">Hosted on EventFlow <ArrowUpRight size={15}/></Link></footer>}
  </div>;
}

export function PublicEventRoute() {
  const { slug } = useParams();
  const remote = useRemote<PublicEvent>(`/public/events/${slug}`);
  if (remote.loading && !remote.data) return <Pending label="Loading event…"/>;
  if (remote.error || !remote.data) return <Unavailable error={remote.error} retry={remote.refresh}/>;
  return <main><EventPage event={remote.data} mode="public"/></main>;
}

export function Confirmation() {
  const { token } = useParams();
  const remote = useRemote<{ token: string; title: string | null; slug: string | null; cancelled: boolean }>(`/public/registrations/${token}`);
  if (remote.loading) return <Pending label="Loading confirmation…"/>;
  if (remote.error || !remote.data) return <Unavailable error={remote.error} retry={remote.refresh}/>;
  const data = remote.data;
  return <main className="confirmation-page"><Link to="/"><Mark/></Link><section className="confirmation-ticket">
    <span className="confirmation-check"><Check size={25}/></span><h1>{data.cancelled ? 'Event cancelled.' : 'You’re on the list.'}</h1>
    <p>{data.cancelled ? 'The organizer has cancelled this event.' : data.title ? `Your place at ${data.title} is confirmed.` : 'Your registration was received.'}</p>
    <div className="ticket-stub"><dl><dt>Registration reference</dt><dd>{data.token}</dd></dl></div>
    {data.slug && <Button asChild variant="secondary"><Link to={`/event/${data.slug}`}>Back to the event<ArrowUpRight size={16}/></Link></Button>}
  </section></main>;
}

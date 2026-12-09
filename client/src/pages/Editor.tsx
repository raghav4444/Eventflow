import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams, useLocation } from 'react-router-dom';
import {
  defaultTheme, detailsSchema, fieldLabels, fieldTypes, optionField, sectionLabels, sectionTypes, systemFields,
  type Details, type Field, type PageConfig, type Section, type TicketSettings, type WorkingEvent,
} from '../../../shared/event';
import { errorMessage, useRemote, write, type Organization } from '../api';
import { Button, MediaInput, Notice, Pending, Unavailable } from '../components/ui';
import { fromLocalTime, timezones, toLocalTime } from '../dates';
import { EventPage } from './Public';
import { Status } from './Studio';

const steps = [['edit', 'Details'], ['builder', 'Event page'], ['form', 'Registration form'], ['tickets', 'Tickets'], ['preview', 'Preview & publish'], ['participants', 'Participants']];
export const useEvent = () => useOutletContext<{ event: WorkingEvent; refresh: () => void }>();
const eventPath = (id: string) => `/dashboard/events/${id}`;

export function EventLayout() {
  const { id } = useParams();
  const path = useLocation().pathname;
  const remote = useRemote<WorkingEvent>(`/events/${id}`);
  if (!remote.data && remote.loading) return <Pending label="Loading event…"/>;
  if (remote.error || !remote.data) return <Unavailable error={remote.error} retry={remote.refresh}/>;
  const event = remote.data;
  return <>
    <Link to="/dashboard/events" className="text-link back-link"><ArrowLeft size={15}/>All events</Link>
    <div className="page-heading editor-title"><div><h1>{event.title}</h1><div className="heading-meta"><Status event={event}/>{event.category && <span>{event.category}</span>}</div></div>
      {(event.status === 'published' || event.status === 'cancelled') &&
        <Button asChild variant="secondary"><Link to={`/event/${event.slug}`} target="_blank" rel="noreferrer">Public page<ArrowUpRight size={16}/></Link></Button>}
    </div>
    <nav className="editor-steps" aria-label="Event setup">{steps.map(([route, name]) => <NavLink key={route} to={`${eventPath(event.id)}/${route}`}>{name}</NavLink>)}</nav>
    <Outlet key={path} context={{ event, refresh: remote.refresh }}/>
  </>;
}

function EditorHeading({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="editor-heading"><h2>{title}</h2>{children && <p className="muted">{children}</p>}</header>;
}

function SaveBar({ busy, message, error, next }: { busy: boolean; message: string; error: string; next?: string }) {
  return <div className="save-bar"><div className="save-actions"><Button disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
    {next && <Button asChild variant="secondary"><Link to={next}>Continue <ArrowRight size={16}/></Link></Button>}</div>
    <Notice status="success">{message}</Notice><Notice>{error}</Notice></div>;
}

function useSave() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function run(operation: () => Promise<void>, success = 'Changes saved.') {
    setBusy(true); setMessage(''); setError('');
    try { await operation(); setMessage(success); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return { busy, message, error, run };
}

export function DetailsEditor({ creating = false }: { creating?: boolean }) {
  const context = useOutletContext<Organization | ReturnType<typeof useEvent>>();
  const event = 'event' in context ? context.event : undefined;
  const navigate = useNavigate();
  const [title, setTitle] = useState(event?.title ?? '');
  const [timezone, setTimezone] = useState(event?.timezone ?? 'Asia/Kolkata');
  const [bannerUrl, setBanner] = useState(event?.bannerUrl ?? '');
  const [logoUrl, setLogo] = useState(event?.logoUrl ?? '');
  const [venueMode, setVenueMode] = useState<Details['venueMode']>(event?.venueMode ?? 'inPerson');
  const [startsAt, setStartsAt] = useState(toLocalTime(event?.startsAt ?? null, timezone));
  const [endsAt, setEndsAt] = useState(toLocalTime(event?.endsAt ?? null, timezone));
  const save = useSave();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = Object.fromEntries(new FormData(e.currentTarget));
    void save.run(async () => {
      const details = detailsSchema.parse({ ...input, title, timezone, venueMode, bannerUrl, logoUrl,
        startsAt: startsAt === toLocalTime(event?.startsAt ?? null, event?.timezone ?? timezone) && event?.timezone === timezone ? event.startsAt : fromLocalTime(startsAt, timezone),
        endsAt: endsAt === toLocalTime(event?.endsAt ?? null, event?.timezone ?? timezone) && event?.timezone === timezone ? event.endsAt : fromLocalTime(endsAt, timezone),
      });
      if (creating) {
        const created = await write<WorkingEvent>('/events', 'POST', details);
        navigate(`${eventPath(created.id)}/builder`);
      } else if (event && 'event' in context) {
        await write(`/events/${event.id}`, 'PATCH', details);
        context.refresh();
      }
    });
  }
  return <>
    {creating && <><Link to="/dashboard/events" className="text-link back-link"><ArrowLeft size={15}/>All events</Link><div className="page-heading"><div><h1>New event</h1><p className="muted">Create a draft, then build the page and registration form.</p></div></div></>}
    <form className="surface editor-form" onSubmit={submit}>
      <EditorHeading title={creating ? 'Start with the details' : 'Event details'}>Only the event title is needed to save a draft.</EditorHeading>
      <div className="form-grid">
        <label>Event title<input required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="The name guests will see"/></label>
        <label>Category<input name="category" maxLength={80} defaultValue={event?.category} placeholder="e.g. Design conference"/></label>
        <label className="span-two">Description<textarea name="description" maxLength={4000} rows={4} defaultValue={event?.description} placeholder="What should guests know about the event?"/></label>
        <label className="span-two">Timezone<select value={timezone} onChange={e => setTimezone(e.target.value)}>{timezones.map(zone => <option key={zone}>{zone}</option>)}</select></label>
        <label>Starts<input type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)}/></label>
        <label>Ends<input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)}/></label>
        <label>Format<select value={venueMode} onChange={e => setVenueMode(e.target.value as Details['venueMode'])}><option value="inPerson">In person</option><option value="online">Online</option></select></label>
        <label>{venueMode === 'online' ? 'Platform or location' : 'Venue or address'}<input name="venue" maxLength={250} defaultValue={event?.venue} placeholder={venueMode === 'online' ? 'e.g. Zoom' : 'e.g. Assembly Hall, Bengaluru'}/></label>
        <label>Contact email<input name="contactEmail" type="email" maxLength={254} defaultValue={event?.contactEmail ?? ('email' in context ? context.email : '')}/></label>
        <label>Contact phone<input name="contactPhone" type="tel" maxLength={30} defaultValue={event?.contactPhone}/></label>
        <MediaInput label="Banner image" value={bannerUrl} onChange={setBanner}/>
        <MediaInput label="Event logo" value={logoUrl} onChange={setLogo}/>
      </div>
      {creating ? <div className="save-bar"><Notice>{save.error}</Notice><Button disabled={save.busy}>{save.busy ? 'Creating…' : 'Create draft'} <ArrowRight size={17}/></Button></div> :
        <SaveBar {...save} next={event && `${eventPath(event.id)}/builder`}/>}
    </form>
  </>;
}

function changeOrder<T>(items: T[], position: number, offset: number) {
  const next = [...items];
  [next[position], next[position + offset]] = [next[position + offset], next[position]];
  return next;
}

function OrderButtons({ position, total, name, onMove, onRemove }: { position: number; total: number; name: string; onMove?: (offset: number) => void; onRemove: () => void }) {
  return <div className="order-buttons">
    {onMove && <><button className="icon-button" type="button" disabled={position === 0} aria-label={`Move ${name} up`} onClick={() => onMove(-1)}><ArrowUp size={16}/></button>
      <button className="icon-button" type="button" disabled={position === total - 1} aria-label={`Move ${name} down`} onClick={() => onMove(1)}><ArrowDown size={16}/></button></>}
    <button className="icon-button remove" type="button" aria-label={`Remove ${name}`} onClick={onRemove}><Trash2 size={16}/></button>
  </div>;
}

export function PageEditor() {
  const { event, refresh } = useEvent();
  const [page, setPage] = useState<PageConfig>(event.page);
  const [type, setType] = useState<Section['type']>('about');
  const [selected, setSelected] = useState<string | undefined>(event.page.sections[0]?.id);
  const save = useSave();
  const edit = (id: string, update: Partial<Section>) => setPage(current => ({ ...current, sections: current.sections.map(section => section.id === id ? { ...section, ...update } : section) }));
  function add() {
    const id = crypto.randomUUID();
    setPage(current => ({ ...current, sections: [...current.sections, { id, type, title: type === 'hero' ? '' : sectionLabels[type], body: '', imageUrl: '', items: [] }] }));
    setSelected(id);
  }
  const [showPreview, setShowPreview] = useState(false);
  return <div className="builder-grid">
    <form className="surface editor-form" onSubmit={e => { e.preventDefault(); void save.run(async () => { await write(`/events/${event.id}/page`, 'PUT', page); refresh(); }); }}>
      <EditorHeading title="Event page">Arrange the sections and choose the type and colours for your public page.</EditorHeading>
      <div className="theme-fields">
        <label>Accent<input type="color" value={page.theme.primary} onChange={e => setPage({ ...page, theme: { ...page.theme, primary: e.target.value } })}/></label>
        <label>Background<input type="color" value={page.theme.background} onChange={e => setPage({ ...page, theme: { ...page.theme, background: e.target.value } })}/></label>
        <label>Typography<select value={page.theme.font} onChange={e => setPage({ ...page, theme: { ...page.theme, font: e.target.value as PageConfig['theme']['font'] } })}>
          <option value="editorial">Editorial serif</option><option value="modern">Modern sans</option><option value="classic">Classic serif</option>
        </select></label>
      </div>
      <div className="builder-items">
        {page.sections.map((section, position) => <div className="builder-item" key={section.id}>
          <div className="builder-row"><button type="button" className="flat-label" aria-expanded={selected === section.id} onClick={() => setSelected(selected === section.id ? undefined : section.id)}>{section.title || sectionLabels[section.type]} <small>{sectionLabels[section.type]}</small></button>
            <OrderButtons position={position} total={page.sections.length} name={section.title || sectionLabels[section.type]}
              onMove={offset => setPage({ ...page, sections: changeOrder(page.sections, position, offset) })}
              onRemove={() => setPage({ ...page, sections: page.sections.filter(item => item.id !== section.id) })}/></div>
          {selected === section.id && <div className="item-fields">
            <label>Heading<input value={section.title} maxLength={140} onChange={e => edit(section.id, { title: e.target.value })} placeholder={section.type === 'hero' ? event.title : sectionLabels[section.type]}/></label>
            <label>Text<textarea value={section.body} rows={4} maxLength={4000} onChange={e => edit(section.id, { body: e.target.value })}/></label>
            <MediaInput label="Section image" value={section.imageUrl} onChange={imageUrl => edit(section.id, { imageUrl })}/>
            {section.type !== 'hero' && <>
              {section.items.map((item, index) => <div className="section-item" key={index}>
                <label>Item title<input value={item.title} maxLength={150} required onChange={e => edit(section.id, { items: section.items.map((item, i) => i === index ? { ...item, title: e.target.value } : item) })}/></label>
                <label>Item details<textarea value={item.detail} maxLength={1200} rows={2} onChange={e => edit(section.id, { items: section.items.map((item, i) => i === index ? { ...item, detail: e.target.value } : item) })}/></label>
                <Button variant="quiet" type="button" onClick={() => edit(section.id, { items: section.items.filter((_, i) => i !== index) })}>Remove item</Button>
              </div>)}
              <Button variant="quiet" type="button" disabled={section.items.length >= 24} onClick={() => edit(section.id, { items: [...section.items, { title: '', detail: '' }] })}><Plus size={16}/>Add item</Button>
            </>}
          </div>}
        </div>)}
      </div>
      <div className="add-row"><label>Section type<select value={type} onChange={e => setType(e.target.value as Section['type'])}>{sectionTypes.map(value => <option value={value} key={value}>{sectionLabels[value]}</option>)}</select></label>
        <Button variant="secondary" type="button" disabled={page.sections.length >= 24} onClick={add}><Plus size={16}/>Add section</Button></div>
      <SaveBar {...save} next={`${eventPath(event.id)}/form`}/>
    </form>
    <section className="live-preview"><div className="section-head"><h2>Live preview</h2><Button type="button" variant="quiet" className="mobile-preview-toggle" aria-expanded={showPreview} onClick={() => setShowPreview(value => !value)}>{showPreview ? 'Hide preview' : 'Show preview'}</Button></div>
      <div className={`preview-frame ${showPreview ? 'show-preview' : ''}`}><EventPage event={previewData(event, page)} mode="mini"/></div>
    </section>
  </div>;
}

export function FormEditor() {
  const { event, refresh } = useEvent();
  const [fields, setFields] = useState(event.fields);
  const [newType, setNewType] = useState<Field['type']>('short');
  const [optionText, setOptionText] = useState<Record<string, string>>(() => Object.fromEntries(event.fields.map(field => [field.key, field.options.join('\n')])));
  const save = useSave();
  const edit = (field: Field) => setFields(current => current.map(item => item.key === field.key ? field : item));
  return <form className="surface editor-form" onSubmit={e => {
    e.preventDefault();
    void save.run(async () => {
      const normalized = fields.map(field => ({ ...field, options: optionField(field.type) ? (optionText[field.key] || '').split('\n').map(value => value.trim()).filter(Boolean) : [] }));
      await write(`/events/${event.id}/form`, 'PUT', { fields: normalized }); refresh();
    });
  }}>
    <EditorHeading title="Registration form">Name and email are always required. Add the questions your attendees need to answer.</EditorHeading>
    <div className="system-fields">{systemFields.map(field => <div key={field.key}><strong>{field.label}</strong><span>Required</span></div>)}</div>
    <div className="builder-items">{fields.map((field, position) => <div className="builder-item item-fields" key={field.key}>
      <div className="builder-row compact"><strong>{field.label || 'New field'}</strong><OrderButtons position={position} total={fields.length} name={field.label || 'field'}
        onMove={offset => setFields(changeOrder(fields, position, offset))} onRemove={() => setFields(fields.filter(item => item.key !== field.key))}/></div>
      <div className="form-grid"><label>Field label<input required maxLength={100} value={field.label} onChange={e => edit({ ...field, label: e.target.value })}/></label>
        <label>Field type<select value={field.type} onChange={e => edit({ ...field, type: e.target.value as Field['type'] })}>{fieldTypes.map(type => <option key={type} value={type}>{fieldLabels[type]}</option>)}</select></label>
        {optionField(field.type) && <label className="span-two">Options, one per line<textarea rows={3} required value={optionText[field.key] ?? ''} onChange={e => setOptionText({ ...optionText, [field.key]: e.target.value })}/></label>}
        <label className="check"><input type="checkbox" checked={field.required} onChange={e => edit({ ...field, required: e.target.checked })}/>Required field</label>
      </div>
    </div>)}</div>
    <div className="add-row"><label>New field type<select value={newType} onChange={e => setNewType(e.target.value as Field['type'])}>{fieldTypes.map(type => <option key={type} value={type}>{fieldLabels[type]}</option>)}</select></label>
      <Button variant="secondary" type="button" disabled={fields.length >= 38} onClick={() => setFields([...fields, { key: crypto.randomUUID(), type: newType, label: '', options: [], required: false }])}><Plus size={16}/>Add field</Button></div>
    <SaveBar {...save} next={`${eventPath(event.id)}/tickets`}/>
  </form>;
}

export function TicketsEditor() {
  const { event, refresh } = useEvent();
  const [tickets, setTickets] = useState<TicketSettings['categories']>(event.tickets);
  const save = useSave();
  return <form className="surface editor-form" onSubmit={e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const instant = (key: 'registrationStarts' | 'registrationEnds') => {
      const input = String(data.get(key) || '');
      return input === toLocalTime(event[key], event.timezone) ? event[key] : fromLocalTime(input, event.timezone);
    };
    void save.run(async () => {
      await write(`/events/${event.id}/tickets`, 'PUT', {
        categories: tickets, capacity: Number(data.get('capacity')), registrationStarts: instant('registrationStarts'), registrationEnds: instant('registrationEnds'),
      });
      refresh();
    });
  }}>
    <EditorHeading title="Tickets & capacity">Set the total number of free registrations and an optional registration window.</EditorHeading>
    <div className="form-grid">
      <label>Event capacity<input type="number" name="capacity" min={Math.max(1, event.reservedCount)} max={1000000} required defaultValue={event.capacity || ''}/></label>
      <div className="field-note"><strong>{event.reservedCount}</strong> reserved · {event.capacity - event.reservedCount} remaining</div>
      <label>Registration opens ({event.timezone})<input type="datetime-local" name="registrationStarts" defaultValue={toLocalTime(event.registrationStarts, event.timezone)}/></label>
      <label>Registration closes ({event.timezone})<input type="datetime-local" name="registrationEnds" defaultValue={toLocalTime(event.registrationEnds, event.timezone)}/></label>
    </div>
    <h3>Ticket categories</h3>
    <div className="builder-items">{tickets.map((ticket, position) => {
      const reserved = event.tickets.find(item => item.id === ticket.id)?.reservedCount ?? 0;
      const change = (update: Partial<typeof ticket>) => setTickets(tickets.map(item => item.id === ticket.id ? { ...item, ...update } : item));
      return <div className="builder-item item-fields" key={ticket.id}>
        <div className="builder-row compact"><strong>{ticket.name || 'New ticket'}</strong><span className="muted">{reserved} reserved</span>
          {!reserved && <OrderButtons position={position} total={tickets.length} name={ticket.name || 'ticket'} onRemove={() => setTickets(tickets.filter(item => item.id !== ticket.id))}/>}</div>
        <div className="form-grid">
          <label>Ticket name<input required maxLength={80} value={ticket.name} onChange={e => change({ name: e.target.value })}/></label>
          <label>Ticket capacity<input type="number" min={Math.max(1, reserved)} max={1000000} required value={ticket.capacity || ''} onChange={e => change({ capacity: Number(e.target.value) })}/></label>
          <label className="check"><input type="checkbox" checked={ticket.active} onChange={e => change({ active: e.target.checked })}/>Available to attendees</label>
        </div>
      </div>;
    })}</div>
    <Button variant="secondary" type="button" disabled={tickets.length >= 30} onClick={() => setTickets([...tickets, { id: crypto.randomUUID(), name: '', capacity: 0, active: true }])}><Plus size={16}/>Add ticket category</Button>
    <SaveBar {...save} next={`${eventPath(event.id)}/preview`}/>
  </form>;
}

function previewData(event: WorkingEvent, page = event.page) {
  return {
    ...event, page: page ?? { theme: defaultTheme, sections: [] },
    fields: [...systemFields.map(field => ({ ...field, options: [] })), ...event.fields],
    tickets: event.tickets.filter(ticket => ticket.active).map(ticket => ({ ...ticket, remaining: Math.min(ticket.capacity - ticket.reservedCount, event.capacity - event.reservedCount) })),
    registration: 'open' as const,
  };
}

export function Preview() {
  const { event, refresh } = useEvent();
  const navigate = useNavigate();
  const control = useSave();
  const [confirmation, setConfirmation] = useState<'cancel' | 'delete'>();
  function action(name: string, message: string) {
    void control.run(async () => {
      if (name === 'delete') { await write(`/events/${event.id}`, 'DELETE'); navigate('/dashboard/events'); }
      else { await write(`/events/${event.id}/${name}`, 'POST'); setConfirmation(undefined); refresh(); }
    }, message);
  }
  const published = event.status === 'published';
  return <>
    <section className="surface publish-panel">
      <EditorHeading title="Review and publish">Preview the saved draft. Publish to put the latest page and form online.</EditorHeading>
      <div className="publish-controls">
        {event.status !== 'cancelled' && <Button type="button" disabled={control.busy} onClick={() => action('publish', 'Event published.')}>{published ? 'Publish updates' : 'Publish event'}<ArrowUpRight size={16}/></Button>}
        {published && <>
          <Button type="button" variant="secondary" disabled={control.busy} onClick={() => action(event.registrationOpen ? 'close' : 'reopen', event.registrationOpen ? 'Registration closed.' : 'Registration reopened.')}>{event.registrationOpen ? 'Close registration' : 'Reopen registration'}</Button>
          <Button type="button" variant="secondary" disabled={control.busy} onClick={() => action('unpublish', 'Public page unpublished.')}>Unpublish event</Button>
          <Button type="button" variant="quiet" disabled={control.busy} onClick={() => setConfirmation('cancel')}>Cancel event</Button>
        </>}
        <Button type="button" variant="quiet" disabled={control.busy} onClick={() => setConfirmation('delete')}>Delete event</Button>
      </div>
      {confirmation && <div className="confirmation-controls">
        <p>{confirmation === 'cancel' ? 'Cancel this event and show a cancellation notice on its public page?' : 'Remove this event from the workspace and take its public page offline?'}</p>
        <Button type="button" variant="danger" disabled={control.busy} onClick={() => action(confirmation, 'Event cancelled.')}>{confirmation === 'cancel' ? 'Confirm cancellation' : 'Confirm deletion'}</Button>
        <Button type="button" variant="quiet" disabled={control.busy} onClick={() => setConfirmation(undefined)}>Go back</Button>
      </div>}
      <Notice>{control.error}</Notice><Notice status="success">{control.message}</Notice>
    </section>
    <div className="preview-frame full-preview"><EventPage event={previewData(event)} mode="preview"/></div>
  </>;
}

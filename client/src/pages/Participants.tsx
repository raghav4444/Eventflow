import { useState, type FormEvent } from 'react';
import { Download, Search } from 'lucide-react';
import type { Answer } from '../../../shared/event';
import { download, errorMessage, useRemote } from '../api';
import { Button, Empty, Notice, Pending, Unavailable } from '../components/ui';
import { dateLabel } from '../dates';
import { useEvent } from './Editor';

type Item = { id: string; publicId: string; name: string; email: string; phone: string; emailStatus: string; createdAt: string; ticket: { name: string }; answers: { key: string; label: string; value: Answer }[] };
type Results = { items: Item[]; total: number; page: number; take: number };
export function Participants() {
  const { event } = useEvent();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const path = `/events/${event.id}`;
  const remote = useRemote<Results>(`${path}/registrations?${query}&page=${page}`);
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new URLSearchParams();
    for (const [key, value] of new FormData(e.currentTarget)) if (value) data.set(key, String(value));
    setPage(1); setQuery(data.toString());
  }
  async function exportCsv() {
    setError(''); setExporting(true);
    try { await download(`${path}/export?${query}`, `${event.slug}-registrations.csv`); }
    catch (error) { setError(errorMessage(error)); }
    finally { setExporting(false); }
  }
  return <>
    <section className="participant-metrics surface" aria-label="Registration totals">
      <div><span>Registrations</span><strong>{event.reservedCount}</strong></div>
      <div><span>Remaining seats</span><strong>{event.capacity - event.reservedCount}</strong></div>
      {event.tickets.map(ticket => <div key={ticket.id}><span>{ticket.name}</span><strong>{ticket.reservedCount} <small>/ {ticket.capacity}</small></strong></div>)}
    </section>
    <section className="surface participants-surface">
      <div className="section-head"><h2>Participants</h2><Button variant="secondary" onClick={exportCsv} disabled={exporting}>{exporting ? 'Exporting…' : 'Export CSV'}<Download size={16}/></Button></div>
      <Notice>{error}</Notice>
      <form className="participant-filters" onSubmit={search}>
        <label>Search<input name="q" type="search" placeholder="Name, email or phone" maxLength={150}/></label>
        <label>Ticket category<select name="category"><option value="">All categories</option>{event.tickets.map(ticket => <option key={ticket.id} value={ticket.id}>{ticket.name}</option>)}</select></label>
        <label>From (UTC)<input name="from" type="date"/></label>
        <label>Through (UTC)<input name="through" type="date"/></label>
        <Button variant="secondary"><Search size={16}/>Apply</Button>
      </form>
      {remote.loading ? <Pending label="Loading participants…"/> : remote.error || !remote.data ? <Unavailable error={remote.error} retry={remote.refresh}/> : <>
        <p className="result-count" role="status">{remote.data.total} {remote.data.total === 1 ? 'registration' : 'registrations'}</p>
        {remote.data.items.length ? <div className="participant-list">{remote.data.items.map(item => <details key={item.id}>
          <summary><span><strong>{item.name}</strong><small>{item.email}</small></span><span>{item.ticket.name}</span><time dateTime={item.createdAt}>{dateLabel(item.createdAt, event.timezone)}</time></summary>
          <dl><dt>Registration ID</dt><dd>{item.publicId}</dd><dt>Phone</dt><dd>{item.phone || '—'}</dd><dt>Confirmation email</dt><dd>{item.emailStatus}</dd>
            {item.answers.slice(2).map(answer => <div className="answer-detail" key={answer.key}><dt>{answer.label}</dt><dd>{Array.isArray(answer.value) ? answer.value.join(', ') : answer.value}</dd></div>)}</dl>
        </details>)}</div> : <Empty title="No matching registrations" description={query ? 'Try another search or date range.' : 'Attendees will appear here as they register.'}/>}
        {remote.data.total > remote.data.take && <div className="pagination"><Button variant="secondary" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>Page {page}</span><Button variant="secondary" type="button" disabled={page * remote.data.take >= remote.data.total} onClick={() => setPage(page + 1)}>Next</Button></div>}
      </>}
    </section>
  </>;
}

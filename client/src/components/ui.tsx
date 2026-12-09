import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { ArrowUpRight, CalendarDays, ImagePlus, LoaderCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api';

export function Mark() {
  return <span className="wordmark"><span className="mark" aria-hidden="true"><i/><i/><i/></span>EventFlow</span>;
}
export function Button({ asChild, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; variant?: 'primary' | 'secondary' | 'quiet' | 'danger' }) {
  const Component = asChild ? Slot : 'button';
  return <Component className={`button button-${variant} ${className}`} {...props} />;
}
export function Notice({ children, status = 'error' }: { children: ReactNode; status?: 'error' | 'success' }) {
  if (!children) return null;
  return <p role={status === 'error' ? 'alert' : 'status'} className={`notice notice-${status}`}>{children}</p>;
}
export function Pending({ label = 'Loading…' }: { label?: string }) {
  return <div className="pending" role="status"><LoaderCircle size={18} />{label}</div>;
}
export function Unavailable({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="unavailable"><h1>Page unavailable</h1><Notice>{errorMessage(error)}</Notice>{retry ? <Button variant="secondary" onClick={retry}>Try again</Button> : <Button asChild variant="secondary"><Link to="/">Go to EventFlow <ArrowUpRight size={16}/></Link></Button>}</div>;
}
export function Empty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty"><CalendarDays size={22} aria-hidden="true"/><h3>{title}</h3><p>{description}</p>{action}</div>;
}
export function MediaInput({ label, value, onChange, upload = true }: { label: string; value: string; onChange: (value: string) => void; upload?: boolean }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function select(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('Choose an image smaller than 5 MB.'); return; }
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('image', file);
      const { url } = await api<{ url: string }>('/media', { method: 'POST', body });
      onChange(url);
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <div className="media-input">
    <label>{label}<input placeholder="https://…" value={value} onChange={event => onChange(event.target.value)}/></label>
    {upload && <label className="button button-secondary upload"><ImagePlus size={16}/>{busy ? 'Uploading…' : 'Upload image'}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => { void select(event.target.files?.[0]); event.target.value = ''; }}/>
    </label>}
    <Notice>{error}</Notice>
  </div>;
}

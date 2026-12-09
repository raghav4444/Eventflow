import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { errorMessage, write, type Organization } from '../api';
import { Button, Mark, MediaInput, Notice } from '../components/ui';

export function Auth({ signup, onSession }: { signup: boolean; onSession: (org: Organization) => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [logo, setLogo] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasDemo = import.meta.env.VITE_ENABLE_DEMO === 'true';
  const demo = !signup && hasDemo;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      const organization = await write<Organization>(`/auth/${signup ? 'register' : 'login'}`, 'POST', signup ? { ...data, logoUrl: logo } : data);
      onSession(organization);
      const next = typeof location.state?.next === 'string' && location.state.next.startsWith('/dashboard') ? location.state.next : '/dashboard';
      navigate(next, { replace: true });
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <main className="auth-layout">
    <div className="auth-art">
      <Link to="/" className="auth-brand" aria-label="EventFlow home"><Mark/></Link>
      <div className="auth-photo">
        <img src="/common-ground.webp" alt="An audience gathers in a brick hall for a design conference"/>
        {hasDemo
          ? <Link className="photo-caption" to="/event/common-ground">Common Ground <span>See a sample event <ArrowRight size={15} aria-hidden="true"/></span></Link>
          : <span className="photo-caption">Common Ground</span>}
      </div>
      <div className="auth-statement"><span>Your events.<br/>Your box office.</span><ArrowDownRight aria-hidden="true"/></div>
    </div>
    <div className="auth-paper">
      <div className="auth-top">
        <Link to="/" className="mobile-brand"><Mark/></Link>
        <span>{signup ? 'Already have an account?' : 'New to EventFlow?'}</span>
        <Link className="text-link" to={signup ? '/login' : '/signup'}>{signup ? 'Sign in' : 'Sign up'} <ArrowRight size={14}/></Link>
      </div>
      <div className="auth-form">
        <h1>{signup ? 'Set up your workspace.' : 'Sign in to EventFlow.'}</h1>
        <p className="muted">{signup ? 'Create an organizer account to publish events and manage registrations.' : 'Open your organizer workspace to publish events and manage registrations.'}</p>
        <form onSubmit={submit}>
          {signup && <label>Organization name<input name="name" required minLength={2} maxLength={100} autoComplete="organization" placeholder="Studio or organization"/></label>}
          <label>Email address<input name="email" required type="email" autoComplete="email" placeholder="you@organization.com" defaultValue={demo ? 'demo@eventflow.example' : ''}/></label>
          {signup && <label>Phone<input name="phone" type="tel" required autoComplete="tel" maxLength={30} placeholder="+91 98765 43210"/></label>}
          <label>Password<span className="password-input"><input name="password" type={visible ? 'text' : 'password'} minLength={10} maxLength={72} required
            autoComplete={signup ? 'new-password' : 'current-password'} placeholder={signup ? 'At least 10 characters' : 'Enter your password'} defaultValue={demo ? 'EventFlow-Demo-2027' : ''}/>
            <button type="button" className="icon-button" onClick={() => setVisible(value => !value)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span>
          </label>
          {signup && <>
            <label>Organization description <small>Optional</small><textarea name="description" maxLength={1000} rows={2}/></label>
            <MediaInput label="Logo URL (optional)" upload={false} value={logo} onChange={setLogo}/>
          </>}
          <Notice>{error}</Notice>
          <Button disabled={busy} className="auth-submit">{busy ? 'Working…' : signup ? 'Create workspace' : 'Sign in'} <ArrowRight size={17}/></Button>
        </form>
      </div>
    </div>
  </main>;
}

import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource-variable/manrope';
import '@fontsource/instrument-serif/latin-400.css';
import './style.css';
import { ApiError, useRemote, type Organization } from './api';
import { Pending, Unavailable } from './components/ui';
import { Auth } from './pages/Auth';
import { DetailsEditor, EventLayout, FormEditor, PageEditor, Preview, TicketsEditor } from './pages/Editor';
import { Participants } from './pages/Participants';
import { Confirmation, PublicEventRoute } from './pages/Public';
import { EventList, Overview, Studio } from './pages/Studio';

function Organizer() {
  const location = useLocation();
  const session = useRemote<Organization>('/auth/me');
  const [override, setOverride] = useState<Organization | null>();
  if (override === undefined && session.loading) return <Pending label="Opening EventFlow…"/>;
  if (override === undefined && session.error && !(session.error instanceof ApiError && session.error.status === 401)) {
    return <Unavailable error={session.error} retry={session.refresh}/>;
  }
  const organization = override === undefined ? session.data : override;
  const signIn = <Auth key="login" signup={false} onSession={setOverride}/>;
  const signUp = <Auth key="signup" signup onSession={setOverride}/>;
  return <Routes>
    <Route path="/" element={<Navigate to={organization ? '/dashboard' : '/login'} replace/>}/>
    <Route path="/login" element={organization ? <Navigate to="/dashboard" replace/> : signIn}/>
    <Route path="/signup" element={organization ? <Navigate to="/dashboard" replace/> : signUp}/>
    <Route path="/dashboard" element={organization ? <Studio organization={organization} onLogout={() => setOverride(null)}/> :
      <Navigate to="/login" replace state={{ next: location.pathname }}/>}>
      <Route index element={<Overview/>}/>
      <Route path="events" element={<EventList/>}/>
      <Route path="events/new" element={<DetailsEditor creating/>}/>
      <Route path="events/:id" element={<EventLayout/>}>
        <Route index element={<Navigate to="edit" replace/>}/>
        <Route path="edit" element={<DetailsEditor/>}/>
        <Route path="builder" element={<PageEditor/>}/>
        <Route path="form" element={<FormEditor/>}/>
        <Route path="tickets" element={<TicketsEditor/>}/>
        <Route path="preview" element={<Preview/>}/>
        <Route path="participants" element={<Participants/>}/>
      </Route>
    </Route>
    <Route path="*" element={<Unavailable error={new Error('This page could not be found.')}/>}/>
  </Routes>;
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><Routes>
  <Route path="/event/:slug" element={<PublicEventRoute/>}/>
  <Route path="/registration/:token" element={<Confirmation/>}/>
  <Route path="*" element={<Organizer/>}/>
</Routes></BrowserRouter>);

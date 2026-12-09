import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import { sectionLabels, type Section } from '../../../shared/event';

export const programAnchor = (section: Section) => `program-${section.id}`;

export function ProgramNavigation({ sections, registrationOpen }: { sections: Section[]; registrationOpen: boolean }) {
  const [current, setCurrent] = useState('');
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      const visible = entries.find(entry => entry.isIntersecting);
      if (visible) setCurrent(visible.target.id);
    }, { rootMargin: '-18% 0px -65% 0px' });
    for (const section of sections) {
      const target = document.getElementById(programAnchor(section));
      if (target) observer.observe(target);
    }
    const registration = document.getElementById('event-registration');
    if (registration) observer.observe(registration);
    return () => observer.disconnect();
  }, [sections]);

  return <div className="program-nav">
    <nav className="program-nav-inner" aria-label="Event program">
      <a className="program-home" href="#event-top">Event details <ArrowUpRight size={14} aria-hidden="true"/></a>
      {sections.length > 0 && <>
        <div className="program-links">
          {sections.map(section => <a key={section.id} href={`#${programAnchor(section)}`}
            aria-current={current === programAnchor(section) ? 'location' : undefined}>{sectionLabels[section.type]}</a>)}
        </div>
        <label className="program-select"><span className="sr-only">Jump to event section</span>
          <select value={sections.some(section => programAnchor(section) === current) ? current : ''}
            onChange={event => { if (event.target.value) window.location.hash = event.target.value; }}>
            <option value="" disabled>Event program</option>
            {sections.map(section => <option key={section.id} value={programAnchor(section)}>{section.title || sectionLabels[section.type]}</option>)}
          </select>
        </label>
      </>}
      {registrationOpen && <a className="program-reserve" href="#event-registration"
        aria-current={current === 'event-registration' ? 'location' : undefined}>Reserve ticket <ArrowDown size={15} aria-hidden="true"/></a>}
    </nav>
    <span className="program-progress" data-program-progress aria-hidden="true"/>
  </div>;
}

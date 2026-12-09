import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { defaultTheme, systemFields, type Details, type Field, type Section } from '../../shared/event';
import { db } from '../src/http';

const email = 'demo@eventflow.example';
const image = '/common-ground.webp';
const timezone = 'Asia/Kolkata';
const day = 86_400_000;
const now = new Date();
const date = (offset: number, hour: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour) + offset * day);
const field: Field = { key: randomUUID(), label: 'Department', type: 'dropdown', required: true, options: ['Design', 'Engineering', 'Operations', 'Other'] };

function section(type: Section['type'], title: string, body = '', items: Section['items'] = []) {
  return { id: randomUUID(), type, title, body, imageUrl: '', items };
}

async function seed() {
  const existing = await db.organization.findUnique({ where: { email } });
  if (existing) { console.log('The demo workspace already exists.'); return; }
  const passwordHash = await bcrypt.hash('EventFlow-Demo-2027', 12);
  await db.$transaction(async transaction => {
    const organization = await transaction.organization.create({ data: {
      name: 'Assembly Studio', email, phone: '+91 80000 01234', passwordHash,
      description: 'An independent design and events studio in Bengaluru.',
    } });
    const entries = [
      { slug: 'common-ground', title: 'Common Ground', category: 'Design conference', venue: 'Assembly Hall, Bengaluru',
        start: 38, status: 'published', capacity: 80, limit: 55, bannerUrl: image,
        description: 'An independent gathering for the people shaping how we work, make and meet. Spend a day with practitioners from across design and culture.',
        guests: [
          { name: 'Mira Nair', email: 'mira@example.test', department: 'Design' },
          { name: 'Aditya Rao', email: 'aditya@example.test', department: 'Engineering' },
          { name: 'Nisha Thomas', email: 'nisha@example.test', department: 'Operations' },
        ] },
      { slug: 'field-notes-workshop', title: 'Field Notes Workshop', category: 'Workshop', venue: 'Workshop Room, Bengaluru',
        start: 65, status: 'draft', capacity: 0, limit: 0, bannerUrl: '',
        description: 'A small working session on documenting research in the field.', guests: [] },
      { slug: 'methods-in-public', title: 'Methods in Public', category: 'Panel discussion', venue: 'Reading Room, Bengaluru',
        start: -18, status: 'published', capacity: 32, limit: 32, bannerUrl: '',
        description: 'A conversation about sharing work before it feels finished.',
        guests: [{ name: 'Ana D’Souza', email: 'ana@example.test', department: 'Design' }] },
    ] as const;
    for (const entry of entries) {
      const startsAt = date(entry.start, 4);
      const endsAt = date(entry.start, 11);
      const details = {
        title: entry.title, description: entry.description, category: entry.category, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
        timezone, venueMode: 'inPerson', venue: entry.venue, contactEmail: email, contactPhone: '', bannerUrl: entry.bannerUrl, logoUrl: '',
      } satisfies Details;
      const sections = [section('hero', '', ''), section('about', 'About the gathering', entry.description)];
      if (entry.slug === 'common-ground') {
        sections[1] = {
          ...sections[1], imageUrl: '/common-ground-print.webp',
          body: 'The program moves from one shared conversation to small working sessions. Bring a question you are working through and leave time to compare notes over lunch.',
        };
        sections.push(section('schedule', 'The day’s program', '', [
          { title: '09:30 · Doors open', detail: 'Pick up your badge and find a seat in the main hall.' },
          { title: '10:15 · Opening conversation', detail: 'Designing places that bring people together.' },
          { title: '14:00 · Working sessions', detail: 'Small group conversations with practicing designers.' },
        ]), {
          ...section('speakers', 'On stage', '', [
            { title: 'Dev Mehta', detail: 'Independent designer and researcher' },
            { title: 'Leela Shah', detail: 'Architect and cultural producer' },
          ]),
          imageUrl: '/common-ground-speakers.webp',
        }, {
          ...section('venue', 'Find the hall', 'Assembly Hall, Bengaluru. Doors open at 09:30 local time.'),
          imageUrl: '/common-ground-venue.webp',
        }, section('contact', 'Contact the organizer'));
      }
      const page = { theme: defaultTheme, sections };
      const event = await transaction.event.create({ data: {
        ...details, startsAt, endsAt, slug: entry.slug, organizationId: organization.id,
        createdAt: date(entry.start === 38 ? -2 : entry.start === 65 ? -5 : -40, 5),
        status: entry.status, registrationOpen: entry.start > 0,
        capacity: entry.capacity, reservedCount: entry.guests.length,
        ...(entry.status === 'published' ? { publishedContent: { ...details, page, fields: [field] } } : {}),
        page: { create: page },
        fields: { create: { ...field, sortOrder: 0 } },
      } });
      if (!entry.limit) continue;
      const ticket = await transaction.ticketCategory.create({ data: {
        eventId: event.id, name: 'General admission', capacity: entry.limit, reservedCount: entry.guests.length, sortOrder: 0,
      } });
      for (const [index, guest] of entry.guests.entries()) {
        await transaction.registration.create({ data: {
          eventId: event.id, ticketCategoryId: ticket.id, name: guest.name, email: guest.email, emailStatus: 'skipped',
          createdAt: date(entry.start > 0 ? -index : entry.start - 4, 2),
          answers: [
            { key: systemFields[0].key, label: systemFields[0].label, value: guest.name },
            { key: systemFields[1].key, label: systemFields[1].label, value: guest.email },
            { key: field.key, label: field.label, value: guest.department },
          ],
        } });
      }
    }
  });
  console.log('Created the Assembly Studio demo workspace.');
}

seed().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());

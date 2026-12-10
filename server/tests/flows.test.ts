import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { systemFields } from '../../shared/event';

const testDatabase = process.env.TEST_DATABASE_URL;
const suffix = randomUUID().slice(0, 8);
const orgEmails = [`harbor-${suffix}@eventflow.test`, `garden-${suffix}@eventflow.test`];
const password = 'A-long-test-password!';
const [nameField, emailField] = systemFields;
const department = randomUUID();
const ticketId = randomUUID();
const secondTicketId = randomUUID();
const details = {
  title: `Printing Futures ${suffix}`, description: 'A day about independent print.', category: 'Conference',
  startsAt: '2030-05-05T09:00:00.000Z', endsAt: '2030-05-05T17:00:00.000Z', timezone: 'Europe/London',
  venueMode: 'inPerson', venue: 'Harbor Assembly Hall', contactEmail: orgEmails[0],
};
const field = { key: department, label: 'Department', type: 'dropdown', required: true, options: ['Editorial', 'Production'] };
const questions = { fields: [field] };
const ticketSettings = {
  capacity: 3, registrationStarts: null, registrationEnds: null,
  categories: [{ id: ticketId, name: 'General admission', capacity: 2, active: true }, { id: secondTicketId, name: 'Studio ticket', capacity: 4, active: true }],
};
const writeHeaders = { 'x-eventflow': '1' };

if (!testDatabase) throw new Error('Set TEST_DATABASE_URL to a dedicated, migrated PostgreSQL test database.');

describe('EventFlow against PostgreSQL', () => {
  let db: typeof import('../src/http').db;
  let visitor: ReturnType<typeof request>;
  let owner: ReturnType<typeof request.agent>;
  let other: ReturnType<typeof request.agent>;
  let eventId: string;
  let slug: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabase;
    process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-session-tests';
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    const [{ createApp }, http] = await Promise.all([import('../src/app'), import('../src/http')]);
    db = http.db;
    const app = createApp();
    visitor = request(app);
    owner = request.agent(app);
    other = request.agent(app);
  });

  afterAll(async () => {
    if (!db) return;
    const scope = { organization: { email: { in: orgEmails } } };
    await db.registration.deleteMany({ where: { event: scope } });
    await db.event.deleteMany({ where: scope });
    await db.organization.deleteMany({ where: { email: { in: orgEmails } } });
    await db.$disconnect();
  });

  it('creates sessions, rejects duplicates and wrong passwords, and restricts request origins', async () => {
    const registration = { name: 'Harbor Editions', email: orgEmails[0], phone: '+44 20 7946 0851', password };
    const signed = await owner.post('/api/v1/auth/register').set(writeHeaders).send(registration).expect(201);
    expect(signed.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(signed.body.data).not.toHaveProperty('passwordHash');
    await visitor.post('/api/v1/auth/register').set(writeHeaders).send(registration).expect(409);
    await visitor.post('/api/v1/auth/login').set(writeHeaders).send({ email: orgEmails[0], password: 'incorrect-password' }).expect(401);
    await visitor.post('/api/v1/auth/login').set('Origin', 'https://invalid.example').set(writeHeaders).send(registration).expect(403);
    await visitor.post('/api/v1/auth/login').send(registration).expect(403);
    await owner.get('/api/v1/auth/me').expect(200);
    await other.post('/api/v1/auth/register').set(writeHeaders).send({ ...registration, email: orgEmails[1] }).expect(201);
  });

  it('counts published schedules independently of draft edits and registration closure', async () => {
    const organization = await db.organization.findUniqueOrThrow({ where: { email: orgEmails[1] } });
    const day = 86400000;
    const at = (days: number) => new Date(Date.now() + days * day).toISOString();
    for (const [index, [start, end]] of [[-1, 1], [2, 3], [-3, -2], [4, 5]].entries()) {
      await db.event.create({ data: {
        organizationId: organization.id, title: 'Schedule fixture', slug: `schedule-${suffix}-${index}`,
        status: index === 3 ? 'draft' : 'published', registrationOpen: false,
        startsAt: at(4), endsAt: at(5), publishedContent: { startsAt: at(start), endsAt: at(end) },
      } });
    }
    const result = await other.get('/api/v1/dashboard/summary').expect(200);
    expect(result.body.data).toMatchObject({ totalEvents: 4, activeEvents: 1, upcomingEvents: 1, pastEvents: 1 });
    await db.event.deleteMany({ where: { organizationId: organization.id } });
  });

  it('persists drafts, validates publishing and isolates all organizer routes', async () => {
    const draft = await owner.post('/api/v1/events').set(writeHeaders).send({ title: details.title }).expect(201);
    eventId = draft.body.data.id;
    slug = draft.body.data.slug;
    const path = `/api/v1/events/${eventId}`;
    await visitor.get(`/api/v1/public/events/${slug}`).expect(404);
    await owner.post(`${path}/publish`).set(writeHeaders).expect(422);
    await owner.get(path).expect(200).expect(response => expect(response.body.data.title).toBe(details.title));
    await visitor.get(path).expect(401);
    await other.get(path).expect(404);
    await other.patch(path).set(writeHeaders).send({ title: 'Another tenant' }).expect(404);
    await other.get(`${path}/registrations`).expect(404);
    await other.get(`${path}/export`).expect(404);
    await other.get('/api/v1/dashboard/summary').expect(200).expect(response => expect(response.body.data.totalEvents).toBe(0));
    await owner.patch(path).set(writeHeaders).send(details).expect(200);
    const page = { theme: { primary: '#aabbcc', background: '#fbfbf7', font: 'classic' }, sections: [
      { id: randomUUID(), type: 'schedule', title: 'Program', body: '', imageUrl: '', items: [{ title: '09:00 Doors', detail: 'Main hall' }] },
      { id: randomUUID(), type: 'hero', title: details.title, body: '', imageUrl: '', items: [] },
    ] };
    await owner.put(`${path}/page`).set(writeHeaders).send(page).expect(200);
    await owner.put(`${path}/form`).set(writeHeaders).send(questions).expect(200);
    await owner.put(`${path}/tickets`).set(writeHeaders).send(ticketSettings).expect(200);
    await owner.post(`${path}/publish`).set(writeHeaders).expect(200);
    await visitor.get(`/api/v1/public/events/${slug}`).expect(200).expect(response => {
      expect(response.body.data.page).toEqual(page);
      expect(response.body.data.fields[2]).toEqual(field);
      expect(response.body.data).not.toHaveProperty('organizationId');
    });
    await owner.put(`${path}/page`).set(writeHeaders).send({ ...page, sections: [...page.sections].reverse() }).expect(200);
    await owner.put(`${path}/form`).set(writeHeaders).send({ fields: [] }).expect(200);
    await visitor.get(`/api/v1/public/events/${slug}`).expect(200).expect(response => {
      expect(response.body.data.page).toEqual(page);
      expect(response.body.data.fields[2]).toEqual(field);
    });
    await owner.put(`${path}/form`).set(writeHeaders).send(questions).expect(200);
  });

  it('validates the published dropdown and saves registration even when email fails', async () => {
    const post = (value: string, address: string) => visitor.post(`/api/v1/public/events/${slug}/register`).set(writeHeaders).send({
      ticketId, answers: { [nameField.key]: '=Spreadsheet safe', [emailField.key]: address, [department]: value },
    });
    await post('Injected option', 'invalid@eventflow.test').expect(422);
    await post('', 'empty@eventflow.test').expect(422);
    process.env.RESEND_API_KEY = 'test-provider-key';
    process.env.EMAIL_FROM = 'test@eventflow.test';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    try {
      const response = await post('Editorial', 'editorial@eventflow.test').expect(201);
      expect(response.body.data.token).toMatch(/^[0-9a-f-]{36}$/);
      const confirmation = await visitor.get(`/api/v1/public/registrations/${response.body.data.token}`).expect(200);
      expect(confirmation.body.data).not.toHaveProperty('email');
      expect(confirmation.body.data).not.toHaveProperty('name');
    } finally {
      vi.unstubAllGlobals();
      delete process.env.RESEND_API_KEY;
      delete process.env.EMAIL_FROM;
    }
    await post('Editorial', 'editorial@eventflow.test').expect(409);
    const result = await owner.get(`/api/v1/events/${eventId}/registrations`).query({
      q: 'editorial@eventflow.test', category: ticketId, from: '2000-01-01', through: '2099-01-01',
    }).expect(200);
    expect(result.body.data.total).toBe(1);
    expect(result.body.data.items[0]).toMatchObject({ emailStatus: 'failed', ticketCategoryId: ticketId });
    const csv = await owner.get(`/api/v1/events/${eventId}/export`).query({ category: ticketId }).expect(200);
    expect(csv.text).toContain('"Department"');
    expect(csv.text).toContain('"Editorial"');
    expect(csv.text).toContain('"\'=Spreadsheet safe"');
  });

  it('enforces category and event capacity in concurrent requests', async () => {
    const register = (ticket: string, label: string) => visitor.post(`/api/v1/public/events/${slug}/register`).set(writeHeaders).send({
      ticketId: ticket, answers: { [nameField.key]: label, [emailField.key]: `${label}@eventflow.test`, [department]: 'Production' },
    });
    const categoryRace = await Promise.all([register(ticketId, 'category-a'), register(ticketId, 'category-b')]);
    expect(categoryRace.map(response => response.status).sort()).toEqual([201, 409]);
    const eventRace = await Promise.all([register(secondTicketId, 'event-a'), register(secondTicketId, 'event-b')]);
    expect(eventRace.map(response => response.status).sort()).toEqual([201, 409]);
    const row = await db.event.findUniqueOrThrow({ where: { id: eventId }, include: { tickets: true } });
    expect(row.reservedCount).toBe(3);
    expect(row.tickets.reduce((sum, ticket) => sum + ticket.reservedCount, 0)).toBe(3);
    await visitor.get(`/api/v1/public/events/${slug}`).expect(200).expect(response => expect(response.body.data.registration).toBe('soldOut'));
  });

  it('enforces windows and keeps closed and cancelled pages visible', async () => {
    const path = `/api/v1/events/${eventId}`;
    const publicPath = `/api/v1/public/events/${slug}`;
    await owner.put(`${path}/tickets`).set(writeHeaders).send({ ...ticketSettings, registrationEnds: '2000-01-01T00:00:00.000Z' }).expect(200);
    await visitor.post(`${publicPath}/register`).set(writeHeaders).send({ ticketId, answers: {} }).expect(409);
    await owner.post(`${path}/close`).set(writeHeaders).expect(200);
    await visitor.get(publicPath).expect(200).expect(response => expect(response.body.data.registration).toBe('closed'));
    await owner.post(`${path}/unpublish`).set(writeHeaders).expect(200);
    await visitor.get(publicPath).expect(404);
    await owner.post(`${path}/publish`).set(writeHeaders).expect(200);
    await owner.post(`${path}/cancel`).set(writeHeaders).expect(200);
    await visitor.get(publicPath).expect(200).expect(response => expect(response.body.data.registration).toBe('cancelled'));
    await owner.delete(path).set(writeHeaders).expect(200);
    await visitor.get(publicPath).expect(404);
    await owner.post('/api/v1/auth/logout').set(writeHeaders).expect(200);
    await owner.get('/api/v1/auth/me').expect(401);
  });
});

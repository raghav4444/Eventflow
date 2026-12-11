import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { type Answer, type Field, email, phone, id, systemFields } from '../../../shared/event.js';
import { clientUrl, db, HttpError } from '../http.js';
import { available, include, ownEvent, publicContent } from './events.js';

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100);
const submission = z.object({
  ticketId: id,
  answers: z.record(id, z.union([z.string().max(4000), z.number().finite(), z.array(z.string().max(100)).max(30)])),
});
const day = z.string().date();
const filtersSchema = z.object({
  q: z.string().trim().max(150).optional(),
  category: id.optional(),
  from: day.optional(),
  through: day.optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
}).refine(value => !value.from || !value.through || value.from <= value.through, 'Choose a valid date range.');

type StoredAnswer = { key: string; label: string; value: Answer };
function validateAnswers(fields: Field[], answers: Record<string, Answer>) {
  const issues: { code: 'custom'; path: string[]; message: string }[] = [];
  const values: StoredAnswer[] = [];
  for (const key of Object.keys(answers)) {
    if (!fields.some(field => field.key === key)) issues.push({ code: 'custom', path: ['answers', key], message: 'The form changed. Refresh before registering.' });
  }
  for (const field of fields) {
    const raw = answers[field.key];
    const value = typeof raw === 'string' ? raw.trim() : raw;
    const empty = value === undefined || value === '' || (Array.isArray(value) && !value.length);
    const report = (message: string) => issues.push({ code: 'custom', path: ['answers', field.key], message });
    if (empty) {
      if (field.required) report(`Enter ${field.label.toLowerCase()}.`);
      continue;
    }
    let normalized: Answer | undefined;
    const string = typeof value === 'string' ? value : undefined;
    switch (field.type) {
      case 'short': normalized = string && string.length <= 250 ? string : undefined; break;
      case 'long': normalized = string; break;
      case 'email': {
        const result = email.safeParse(string);
        if (result.success) normalized = result.data;
        break;
      }
      case 'phone': if (phone.safeParse(string).success) normalized = string; break;
      case 'date': if (day.safeParse(string).success) normalized = string; break;
      case 'number': {
        const numeric = typeof value === 'number' || (string && /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(string));
        if (numeric && Number.isFinite(Number(value))) normalized = Number(value);
        break;
      }
      case 'dropdown':
      case 'radio': if (string && field.options.includes(string)) normalized = string; break;
      case 'checkbox':
        if (Array.isArray(value) && new Set(value).size === value.length && value.every(item => field.options.includes(item))) normalized = value;
        break;
    }
    if (normalized === undefined) report(`Enter a valid value for ${field.label.toLowerCase()}.`);
    else values.push({ key: field.key, label: field.label, value: normalized });
  }
  if (issues.length) throw new z.ZodError(issues);
  return values;
}

const messages = {
  early: 'Registration has not opened yet.', closed: 'Registration is closed.',
  cancelled: 'This event has been cancelled.', soldOut: 'This event is sold out.',
};
const visible = ['published', 'cancelled'] satisfies Prisma.EnumEventStatusFilter['in'];

async function sendConfirmation(address: string, title: string, token: string) {
  const capturePort = process.env.EMAIL_CAPTURE_PORT;
  if (capturePort && (process.env.NODE_ENV === 'production' || !/^\d{1,5}$/.test(capturePort) || Number(capturePort) < 1 || Number(capturePort) > 65535)) return 'failed';
  if (!capturePort && (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)) return 'skipped';
  const endpoint = capturePort ? `http://127.0.0.1:${capturePort}/emails` : 'https://api.resend.com/emails';
  const headers: Record<string, string> = { 'content-type': 'application/json', 'idempotency-key': token };
  if (!capturePort) headers.authorization = `Bearer ${process.env.RESEND_API_KEY}`;
  try {
    const result = await fetch(endpoint, {
      method: 'POST',
      headers, redirect: 'error',
      body: JSON.stringify({
        from: capturePort ? 'EventFlow <demo@eventflow.test>' : process.env.EMAIL_FROM, to: [address], subject: `Registration confirmed · ${title.replace(/[\r\n]+/g, ' ')}`,
        text: `Your place at ${title} is confirmed.\n\nView your confirmation: ${clientUrl}/registration/${token}`,
      }),
      signal: AbortSignal.timeout(4000),
    });
    return result.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

export const publicRoutes = Router();
publicRoutes.get('/events/:slug', async (request, response) => {
  const slug = slugSchema.parse(request.params.slug);
  const event = await db.event.findFirst({ where: { slug, status: { in: visible }, deletedAt: null }, include });
  if (!event?.publishedContent) throw new HttpError(404, 'This event is unavailable.');
  response.json({ data: publicContent(event) });
});
const publicLimit = rateLimit({
  windowMs: 15 * 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { message: 'Too many attempts. Please try again shortly.' } },
});
publicRoutes.post('/events/:slug/register', publicLimit, async (request, response) => {
  const slug = slugSchema.parse(request.params.slug);
  const input = submission.parse(request.body);
  const { registration, eventTitle } = await db.$transaction(async transaction => {
    const rows = await transaction.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Event" WHERE slug = ${slug} AND "deletedAt" IS NULL
      AND status IN ('published', 'cancelled') FOR UPDATE`;
    if (!rows.length) throw new HttpError(404, 'This event is unavailable.');
    const event = await transaction.event.findUniqueOrThrow({ where: { id: rows[0].id }, include });
    if (!event.publishedContent) throw new HttpError(404, 'This event is unavailable.');
    const state = available(event);
    if (state !== 'open') throw new HttpError(409, messages[state]);
    const snapshot = publicContent(event);
    const answers = validateAnswers(snapshot.fields, input.answers);
    const name = answers.find(item => item.key === systemFields[0].key)!.value as string;
    const email = answers.find(item => item.key === systemFields[1].key)!.value as string;
    const phoneField = snapshot.fields.find(field => field.type === 'phone' && answers.some(item => item.key === field.key));
    const phone = (phoneField && answers.find(item => item.key === phoneField.key)?.value as string) || '';
    if (await transaction.registration.findUnique({ where: { eventId_email: { eventId: event.id, email } }, select: { id: true } })) {
      throw new HttpError(409, 'A registration with this email already exists.');
    }
    const ticket = event.tickets.find(ticket => ticket.id === input.ticketId && ticket.active);
    if (!ticket) throw new HttpError(422, 'Choose an available ticket.');
    const reservedTicket = await transaction.ticketCategory.updateMany({
      where: { id: ticket.id, eventId: event.id, active: true, reservedCount: { lt: ticket.capacity } },
      data: { reservedCount: { increment: 1 } },
    });
    if (!reservedTicket.count) throw new HttpError(409, 'That ticket category is sold out.');
    const reservedEvent = await transaction.event.updateMany({
      where: { id: event.id, status: 'published', registrationOpen: true, reservedCount: { lt: event.capacity } },
      data: { reservedCount: { increment: 1 } },
    });
    if (!reservedEvent.count) throw new HttpError(409, 'This event is sold out.');
    const registration = await transaction.registration.create({
      data: { eventId: event.id, ticketCategoryId: ticket.id, name, email, phone, answers },
      select: { id: true, publicId: true },
    });
    return { registration, eventTitle: snapshot.title };
  });
  const address = email.parse(input.answers[systemFields[1].key]);
  const emailStatus = await sendConfirmation(address, eventTitle, registration.publicId);
  try {
    await db.registration.update({ where: { id: registration.id }, data: { emailStatus } });
  } catch {
    console.error('Unable to store confirmation delivery status.');
  }
  response.status(201).json({ data: { token: registration.publicId } });
});
publicRoutes.get('/registrations/:token', async (request, response) => {
  const publicId = id.parse(request.params.token);
  const item = await db.registration.findUnique({
    where: { publicId }, select: { publicId: true, event: { select: { slug: true, status: true, deletedAt: true, publishedContent: true } } },
  });
  if (!item) throw new HttpError(404, 'Confirmation not found.');
  const event = item.event;
  const linked = !event.deletedAt && (event.status === 'published' || event.status === 'cancelled');
  const title = linked ? (event.publishedContent as { title: string } | null)?.title ?? null : null;
  response.json({ data: { token: item.publicId, title, slug: linked ? event.slug : null, cancelled: event.status === 'cancelled' } });
});

function registrationFilters(eventId: string, raw: unknown): { where: Prisma.RegistrationWhereInput; page: number } {
  const { q, from, through, category, page } = filtersSchema.parse(raw);
  const nextDay = through ? new Date(new Date(through).getTime() + 86_400_000) : undefined;
  return {
    page,
    where: {
      eventId,
      ...(category ? { ticketCategoryId: category } : {}),
      createdAt: { gte: from ? new Date(from) : undefined, lt: nextDay },
      ...(q ? { OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
      ] } : {}),
    },
  };
}

export const participants = Router();
participants.get('/:id/registrations', async (request, response) => {
  const event = await ownEvent(id.parse(request.params.id), response.locals.organization.id);
  const { where, page } = registrationFilters(event.id, request.query);
  const take = 25;
  const [items, total] = await Promise.all([
    db.registration.findMany({
      where, skip: (page - 1) * take, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { ticket: { select: { name: true } } },
    }),
    db.registration.count({ where }),
  ]);
  response.json({ data: { items, total, page, take } });
});
function csvCell(value: unknown) {
  const text = Array.isArray(value) ? value.join('; ') : String(value ?? '');
  const escaped = /^[\t\r\n]|^[\s\uFEFF]*[=+\-@]/u.test(text) ? `'${text}` : text;
  return `"${escaped.replace(/"/g, '""')}"`;
}
participants.get('/:id/export', async (request, response) => {
  const event = await ownEvent(id.parse(request.params.id), response.locals.organization.id);
  const { where } = registrationFilters(event.id, request.query);
  const registrations = await db.registration.findMany({
    where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { ticket: { select: { name: true } } },
  });
  const columns = new Map<string, string>(event.fields.map(field => [field.key, field.label]));
  const registrationAnswers = registrations.map(registration => new Map((registration.answers as StoredAnswer[]).map(answer => {
    if (!systemFields.some(field => field.key === answer.key) && !columns.has(answer.key)) columns.set(answer.key, answer.label);
    return [answer.key, answer.value];
  })));
  const labels = ['Registration ID', 'Name', 'Email', 'Phone', 'Ticket', 'Registered (UTC)', ...columns.values()];
  const distinct = new Set<string>();
  const headers = labels.map(label => {
    let result = label;
    let counter = 2;
    while (distinct.has(result.toLowerCase())) result = `${label} (${counter++})`;
    distinct.add(result.toLowerCase());
    return result;
  });
  const rows = registrations.map((item, index) => [
    item.publicId, item.name, item.email, item.phone, item.ticket.name, item.createdAt.toISOString(),
    ...Array.from(columns.keys(), key => registrationAnswers[index].get(key)),
  ]);
  response.type('text/csv').attachment(`${event.slug}-registrations.csv`)
    .send('\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n'));
});

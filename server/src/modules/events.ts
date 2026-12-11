import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import {
  defaultTheme, detailsSchema, formSchema, id, pageSchema, systemFields, ticketsSchema,
  type Details, type Field, type PageConfig, type PublicEvent,
} from '../../../shared/event.js';
import { db, HttpError } from '../http.js';

export type Tx = Prisma.TransactionClient;
export const include = {
  page: true, fields: { orderBy: { sortOrder: 'asc' } }, tickets: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.EventInclude;
type EventRow = Prisma.EventGetPayload<{ include: typeof include }>;
type Snapshot = Details & { page: PageConfig; fields: Field[] };
export type PublishedEvent = EventRow & { publishedContent: Prisma.JsonValue };

const eventScope = (organizationId: string) => ({ organizationId, deletedAt: null });
export async function ownEvent(eventId: string, organizationId: string, connection: Tx = db) {
  const event = await connection.event.findFirst({ where: { id: eventId, ...eventScope(organizationId) }, include });
  if (!event) throw new HttpError(404, 'Event not found.');
  return event;
}

export function editEvent<T>(eventId: string, organizationId: string, action: (transaction: Tx, event: EventRow) => Promise<T>) {
  return db.$transaction(async transaction => {
    const rows = await transaction.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Event" WHERE id = ${eventId}::uuid AND "organizationId" = ${organizationId}::uuid
      AND "deletedAt" IS NULL FOR UPDATE`;
    if (!rows.length) throw new HttpError(404, 'Event not found.');
    return action(transaction, await ownEvent(eventId, organizationId, transaction));
  });
}

export function content(event: EventRow): Snapshot {
  const { title, description, category, timezone, venueMode, venue, contactEmail, contactPhone, bannerUrl, logoUrl } = event;
  return {
    title, description, category, timezone, venueMode: venueMode as Details['venueMode'], venue, contactEmail, contactPhone, bannerUrl, logoUrl,
    startsAt: event.startsAt?.toISOString() ?? null, endsAt: event.endsAt?.toISOString() ?? null,
    page: event.page ? pageSchema.parse(event.page) : { theme: defaultTheme, sections: [] },
    fields: event.fields.map(({ key, label, type, required, options }) =>
      ({ key, label, type: type as Field['type'], required, options: options as string[] })),
  };
}

function workingEvent(event: EventRow) {
  const { id, slug, status, capacity, reservedCount, registrationOpen, registrationStarts, registrationEnds, tickets, createdAt } = event;
  return { ...content(event), id, slug, status, capacity, reservedCount, registrationOpen, registrationStarts, registrationEnds, tickets, createdAt };
}

export function available(event: EventRow, now = new Date()): PublicEvent['registration'] {
  if (event.status === 'cancelled') return 'cancelled';
  if (!event.registrationOpen || (event.registrationEnds && now >= event.registrationEnds)) return 'closed';
  if (event.registrationStarts && now < event.registrationStarts) return 'early';
  if (event.reservedCount >= event.capacity || !event.tickets.some(ticket => ticket.active && ticket.reservedCount < ticket.capacity)) return 'soldOut';
  return 'open';
}

export function publicContent(event: PublishedEvent) {
  const snapshot = event.publishedContent as unknown as Snapshot;
  return {
    ...snapshot, slug: event.slug,
    fields: [...systemFields.map(field => ({ ...field, options: [] })), ...snapshot.fields],
    registration: available(event), registrationStarts: event.registrationStarts, registrationEnds: event.registrationEnds,
    tickets: event.tickets.filter(ticket => ticket.active).map(ticket => ({
      id: ticket.id, name: ticket.name, remaining: Math.min(ticket.capacity - ticket.reservedCount, event.capacity - event.reservedCount),
    })),
  };
}

export const detailsData = (details: Details) => ({
  ...details,
  startsAt: details.startsAt ? new Date(details.startsAt) : null,
  endsAt: details.endsAt ? new Date(details.endsAt) : null,
});

export const events = Router();
events.get('/', async (_request, response) => {
  const list = await db.event.findMany({
    where: eventScope(response.locals.organization.id), include, orderBy: { createdAt: 'desc' },
  });
  response.json({ data: list.map(workingEvent) });
});

events.post('/', async (request, response) => {
  const details = detailsSchema.parse(request.body);
  const stem = details.title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80).replace(/-$/, '') || 'event';
  const organizationId = response.locals.organization.id as string;
  const data = {
    ...detailsData(details), organizationId,
    page: { create: { theme: defaultTheme, sections: [
      { id: randomUUID(), type: 'hero', title: '', body: '', imageUrl: '', items: [] },
      { id: randomUUID(), type: 'about', title: 'About the event', body: '', imageUrl: '', items: [] },
    ] } },
  };
  let event;
  try {
    event = await db.event.create({ data: { ...data, slug: stem }, include });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
    event = await db.event.create({ data: { ...data, slug: `${stem}-${randomUUID().slice(0, 8)}` }, include });
  }
  response.status(201).json({ data: workingEvent(event) });
});

events.param('id', (request, _response, next, raw) => {
  request.params.id = id.parse(raw);
  next();
});
events.get('/:id', async (request, response) => {
  response.json({ data: workingEvent(await ownEvent(request.params.id, response.locals.organization.id)) });
});
events.patch('/:id', async (request, response) => {
  const event = await editEvent(request.params.id, response.locals.organization.id, async (transaction, current) => {
    const incoming = detailsSchema.innerType().partial().parse(request.body);
    const details = detailsSchema.parse({ ...content(current), ...incoming });
    return transaction.event.update({ where: { id: current.id }, data: detailsData(details), include });
  });
  response.json({ data: workingEvent(event) });
});
events.delete('/:id', async (request, response) => {
  await editEvent(request.params.id, response.locals.organization.id, (transaction, event) =>
    transaction.event.update({ where: { id: event.id }, data: { deletedAt: new Date(), registrationOpen: false } }));
  response.json({ data: null });
});

events.put('/:id/page', async (request, response) => {
  const page = pageSchema.parse(request.body);
  await editEvent(request.params.id, response.locals.organization.id, async (transaction, event) => {
    await transaction.pageConfig.upsert({ where: { eventId: event.id }, create: { eventId: event.id, ...page }, update: page });
  });
  response.json({ data: page });
});
events.put('/:id/form', async (request, response) => {
  const { fields } = formSchema.parse(request.body);
  await editEvent(request.params.id, response.locals.organization.id, async (transaction, event) => {
    await transaction.formField.deleteMany({ where: { eventId: event.id } });
    await transaction.formField.createMany({ data: fields.map((field, sortOrder) => ({ ...field, sortOrder, eventId: event.id })) });
  });
  response.json({ data: fields });
});
events.put('/:id/tickets', async (request, response) => {
  const { capacity, registrationStarts, registrationEnds, categories } = ticketsSchema.parse(request.body);
  const updated = await editEvent(request.params.id, response.locals.organization.id, async (transaction, event) => {
    if (capacity < event.reservedCount) throw new HttpError(409, 'Event capacity cannot be below existing registrations.');
    if (event.status === 'published' && !categories.some(ticket => ticket.active)) {
      throw new HttpError(422, 'Keep at least one active ticket category while the event is published.');
    }
    for (const ticket of event.tickets) {
      const replacement = categories.find(category => category.id === ticket.id);
      if (ticket.reservedCount > 0 && (!replacement || replacement.capacity < ticket.reservedCount)) {
        throw new HttpError(409, 'Keep categories with registrations and set capacity at or above seats reserved. You can deactivate a category.');
      }
    }
    await transaction.ticketCategory.deleteMany({ where: { eventId: event.id, id: { notIn: categories.map(category => category.id) } } });
    for (const [sortOrder, category] of categories.entries()) {
      const data = { name: category.name, capacity: category.capacity, active: category.active, sortOrder };
      if (event.tickets.some(ticket => ticket.id === category.id)) {
        await transaction.ticketCategory.update({ where: { id: category.id }, data });
      } else {
        await transaction.ticketCategory.create({ data: { id: category.id, eventId: event.id, ...data } });
      }
    }
    return transaction.event.update({
      where: { id: event.id },
      data: { capacity, registrationStarts: registrationStarts ? new Date(registrationStarts) : null, registrationEnds: registrationEnds ? new Date(registrationEnds) : null },
      include,
    });
  });
  response.json({ data: workingEvent(updated) });
});

const transitions = ['publish', 'unpublish', 'close', 'reopen', 'cancel'] as const;
for (const action of transitions) {
  events.post(`/:id/${action}`, async (request, response) => {
    const updated = await editEvent(request.params.id, response.locals.organization.id, async (transaction, event) => {
      const update: Prisma.EventUpdateInput = {};
      if (action === 'publish') {
        if (event.status === 'cancelled') throw new HttpError(409, 'Cancelled events cannot be published again.');
        const snapshot = content(event);
        if (!snapshot.description || !snapshot.category || !snapshot.startsAt || !snapshot.endsAt || !snapshot.venue || !snapshot.contactEmail) {
          throw new HttpError(422, 'Complete the description, category, dates, venue and contact email before publishing.');
        }
        if (event.capacity < 1 || !event.tickets.some(ticket => ticket.active)) {
          throw new HttpError(422, 'Set event capacity and add an active ticket category before publishing.');
        }
        pageSchema.parse(snapshot.page);
        formSchema.parse({ fields: snapshot.fields });
        update.status = 'published';
        update.publishedContent = snapshot;
      } else if (action === 'unpublish') {
        if (event.status !== 'published' && event.status !== 'cancelled') throw new HttpError(409, 'Only a visible event can be unpublished.');
        if (event.status === 'cancelled') throw new HttpError(409, 'A cancelled event stays visible unless it is deleted.');
        update.status = 'unpublished';
      } else {
        if (event.status !== 'published') throw new HttpError(409, 'Publish the event before changing its registration status.');
        update.registrationOpen = action === 'reopen';
        if (action === 'cancel') update.status = 'cancelled';
      }
      return transaction.event.update({ where: { id: event.id }, data: update, include });
    });
    response.json({ data: workingEvent(updated) });
  });
}

export const dashboard = Router();
dashboard.get('/summary', async (_request, response) => {
  const scope = eventScope(response.locals.organization.id);
  const now = new Date();
  const [totalEvents, publishedEvents, totalRegistrations, periods, recentEvents, recentRegistrations] = await Promise.all([
    db.event.count({ where: scope }),
    db.event.count({ where: { ...scope, status: 'published' } }),
    db.registration.count({ where: { event: scope } }),
    db.$queryRaw<{ activeEvents: number; upcomingEvents: number; pastEvents: number }[]>`
      SELECT count(*) FILTER (WHERE start_at <= ${now} AND end_at > ${now})::int AS "activeEvents",
             count(*) FILTER (WHERE start_at > ${now})::int AS "upcomingEvents",
             count(*) FILTER (WHERE end_at <= ${now})::int AS "pastEvents"
      FROM (
        SELECT ("publishedContent"->>'startsAt')::timestamptz AS start_at,
               ("publishedContent"->>'endsAt')::timestamptz AS end_at
        FROM "Event" WHERE "organizationId" = ${scope.organizationId}::uuid
          AND "deletedAt" IS NULL AND status = 'published'
      ) AS published_schedule`,
    db.event.findMany({ where: scope, include, orderBy: { createdAt: 'desc' }, take: 5 }),
    db.registration.findMany({
      where: { event: scope }, orderBy: { createdAt: 'desc' }, take: 5,
      select: { id: true, name: true, createdAt: true, event: { select: { id: true, title: true } } },
    }),
  ]);
  response.json({ data: { totalEvents, publishedEvents, totalRegistrations, ...periods[0],
    recentEvents: recentEvents.map(workingEvent), recentRegistrations } });
});

import { z } from 'zod';

export const email = z.string().trim().email().max(254).toLowerCase();
export const phone = z.string().trim().max(30).refine(
  value => /^\+?[\d ().-]+$/.test(value) && value.replace(/\D/g, '').length >= 7 && value.replace(/\D/g, '').length <= 15,
  'Enter a valid phone number.',
);
export const localMediaPath = /^\/api\/v1\/public\/media\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$/;
export const mediaUrl = z.union([
  z.string().url().max(2000).refine(value => /^https:\/\//i.test(value), 'Use an HTTPS image URL.'),
  z.enum(['/common-ground.webp', '/common-ground-print.webp', '/common-ground-speakers.webp', '/common-ground-venue.webp']),
  z.string().regex(localMediaPath),
  z.literal(''),
]);
const text = (max: number) => z.string().trim().max(max);
const required = (max: number) => text(max).min(1, 'This field is required.');
const instant = z.string().datetime().nullable();
export const id = z.string().uuid();
export const detailsSchema = z.object({
  title: required(120),
  description: text(4000).default(''),
  category: text(80).default(''),
  startsAt: instant.default(null),
  endsAt: instant.default(null),
  timezone: z.string().max(80).refine(value => {
    try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; }
    catch { return false; }
  }, 'Choose a valid timezone.').default('Asia/Kolkata'),
  venueMode: z.enum(['inPerson', 'online']).default('inPerson'),
  venue: text(250).default(''),
  contactEmail: z.union([email, z.literal('')]).default(''),
  contactPhone: z.union([phone, z.literal('')]).default(''),
  bannerUrl: mediaUrl.default(''),
  logoUrl: mediaUrl.default(''),
}).refine(value => !value.startsAt || !value.endsAt || Date.parse(value.startsAt) < Date.parse(value.endsAt), {
  path: ['endsAt'],
  message: 'End time must be after the start time.',
});

export const sectionTypes = ['hero', 'about', 'schedule', 'speakers', 'sponsors', 'venue', 'faqs', 'contact'] as const;
export const sectionLabels = {
  hero: 'Hero', about: 'About', schedule: 'Schedule', speakers: 'Speakers', sponsors: 'Sponsors',
  venue: 'Venue', faqs: 'FAQs', contact: 'Contact',
};
export const sectionSchema = z.object({
  id,
  type: z.enum(sectionTypes),
  title: text(140),
  body: text(4000),
  imageUrl: mediaUrl,
  items: z.array(z.object({ title: required(150), detail: text(1200) })).max(24),
});
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
export const pageSchema = z.object({
  theme: z.object({ primary: color, background: color, font: z.enum(['editorial', 'modern', 'classic']) }),
  sections: z.array(sectionSchema).max(24)
    .refine(items => new Set(items.map(item => item.id)).size === items.length, 'Section IDs must be unique.'),
});
export const defaultTheme = { primary: '#c8e755', background: '#f4f4ef', font: 'editorial' } as const;

export const fieldTypes = ['short', 'long', 'email', 'phone', 'number', 'dropdown', 'radio', 'checkbox', 'date'] as const;
export const fieldLabels = {
  short: 'Short text', long: 'Long text', email: 'Email', phone: 'Phone', number: 'Number',
  dropdown: 'Dropdown', radio: 'Radio', checkbox: 'Checkboxes', date: 'Date',
};
export const systemFields = [
  { key: '00000000-0000-4000-8000-000000000001', label: 'Full name', type: 'short', required: true, options: [] },
  { key: '00000000-0000-4000-8000-000000000002', label: 'Email address', type: 'email', required: true, options: [] },
] as const;
export const optionField = (type: string) => ['dropdown', 'radio', 'checkbox'].includes(type);
const formField = z.object({
  key: id, label: required(100), type: z.enum(fieldTypes), required: z.boolean(),
  options: z.array(required(100)).max(30),
}).superRefine((field, context) => {
  const options = field.options;
  if (optionField(field.type) && (!options.length || new Set(options).size !== options.length))
    context.addIssue({ code: 'custom', path: ['options'], message: 'Add distinct options for this field.' });
  if (!optionField(field.type) && options.length)
    context.addIssue({ code: 'custom', path: ['options'], message: 'This field type does not accept options.' });
});
export const formSchema = z.object({
  fields: z.array(formField).max(38)
    .refine(fields => new Set(fields.map(field => field.key)).size === fields.length, 'Field IDs must be unique.')
    .refine(fields => fields.every(field => !systemFields.some(system => system.key === field.key)), 'Name and email are reserved fields.'),
});

const maxCapacity = 1_000_000;
export const ticketsSchema = z.object({
  capacity: z.number().int().min(1).max(maxCapacity),
  registrationStarts: instant,
  registrationEnds: instant,
  categories: z.array(z.object({ id, name: required(80), capacity: z.number().int().min(1).max(maxCapacity), active: z.boolean() }))
    .max(30)
    .refine(items => new Set(items.map(item => item.id)).size === items.length, 'Ticket IDs must be unique.')
    .refine(items => new Set(items.map(item => item.name.toLowerCase())).size === items.length, 'Ticket names must be unique.'),
}).refine(value => !value.registrationStarts || !value.registrationEnds || Date.parse(value.registrationStarts) < Date.parse(value.registrationEnds), {
  path: ['registrationEnds'], message: 'Registration must close after it opens.',
});

export type Details = z.infer<typeof detailsSchema>;
export type PageConfig = z.infer<typeof pageSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Field = z.infer<typeof formField>;
export type TicketSettings = z.infer<typeof ticketsSchema>;
export type Ticket = TicketSettings['categories'][number] & { reservedCount: number };
export type EventStatus = 'draft' | 'published' | 'unpublished' | 'cancelled';
export type WorkingEvent = Details & {
  id: string; slug: string; status: EventStatus; page: PageConfig; fields: Field[];
  tickets: Ticket[]; registrationOpen: boolean; capacity: number; reservedCount: number;
  registrationStarts: string | null; registrationEnds: string | null; createdAt: string;
};
export type PublicEvent = Details & {
  slug: string; page: PageConfig; fields: Field[];
  tickets: { id: string; name: string; remaining: number }[];
  registration: 'open' | 'early' | 'closed' | 'soldOut' | 'cancelled';
  registrationStarts: string | null; registrationEnds: string | null;
};
export type Answer = string | number | string[];

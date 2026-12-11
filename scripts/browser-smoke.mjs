/* global document, window */
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';

const base = process.env.BROWSER_BASE_URL || 'http://localhost:5173';
const screenshotDir = process.env.SCREENSHOTS_DIR;
const videoDir = process.env.VIDEO_DIR;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const size = { width: 1440, height: 900 };
const context = await browser.newContext({ viewport: size, recordVideo: videoDir ? { dir: videoDir, size } : undefined });
const page = await context.newPage();
const anonymous = videoDir ? page : await browser.newPage({ viewport: size });
const failures = [];
for (const tab of new Set([page, anonymous])) tab.on('pageerror', error => failures.push(error.message));
const suffix = randomUUID().slice(0, 6);
const title = videoDir ? 'Open Studio Saturday' : `Open Studio ${suffix}`;
const username = `studio-${suffix}@eventflow.test`;

async function chapter(text, tab = page) {
  if (!videoDir) return;
  console.log('Recording:', text);
  await tab.evaluate(text => {
    document.querySelector('[data-demo-caption]')?.remove();
    const caption = document.createElement('div');
    caption.dataset.demoCaption = 'true';
    caption.textContent = text;
    caption.style.cssText = 'position:fixed;z-index:99999;bottom:20px;left:50%;transform:translateX(-50%);max-width:calc(100% - 36px);padding:14px 22px;border-radius:5px;background:#23271c;color:#fffefa;font:650 19px/1.4 system-ui;box-shadow:0 4px 16px #0003;pointer-events:none;text-align:center';
    document.body.append(caption);
  }, text);
  await delay(15_000);
  await tab.evaluate(() => document.querySelector('[data-demo-caption]')?.remove());
}

async function responsive(tab, path, heading, name) {
  for (const width of [1440, 768, 390]) {
    await tab.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await tab.goto(base + path);
    await expect(tab.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
    await tab.evaluate(() => document.fonts.ready);
    const overflow = await tab.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    assert.equal(overflow, false, `${path} overflows at ${width}px`);
    if (screenshotDir) await tab.screenshot({ path: resolve(screenshotDir, `${name}-${width}.png`), fullPage: true, animations: 'disabled' });
  }
  await tab.setViewportSize(size);
}

try {
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  if (screenshotDir) {
    await responsive(page, '/login', 'Sign in to EventFlow.', 'sign-in');
    await page.getByLabel('Email address').fill('demo@eventflow.example');
    await page.getByLabel('Password', { exact: true }).fill('EventFlow-Demo-2027');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await responsive(page, '/dashboard', 'Overview', 'overview');
    await responsive(anonymous, '/event/common-ground', 'Common Ground', 'public');
    for (const width of [1440, 768, 390]) {
      await anonymous.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await anonymous.goto('about:blank');
      await anonymous.goto(base + '/event/common-ground#event-registration');
      const registration = anonymous.locator('#event-registration');
      await expect(registration.getByRole('heading', { name: 'Reserve your place.' })).toBeVisible();
      await expect.poll(async () => (await registration.boundingBox())?.y).toBeGreaterThanOrEqual(0);
      await expect.poll(async () => (await registration.boundingBox())?.y).toBeLessThan(130);
      await anonymous.screenshot({ path: resolve(screenshotDir, `registration-${width}.png`), animations: 'disabled' });
    }
    await anonymous.setViewportSize(size);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in to EventFlow.' })).toBeVisible();
  }
  await page.goto(base + '/signup');
  await expect(page.getByRole('heading', { name: 'Set up your workspace.' })).toBeVisible();
  await chapter('Create an organizer account. Each workspace has its own events and attendees.');
  await page.getByLabel('Organization name').fill('Paper & Form Studio');
  await page.getByLabel('Email address').fill(username);
  await page.getByLabel('Phone', { exact: true }).fill('+91 80000 01234');
  await page.getByLabel('Password', { exact: true }).fill('Studio-Saturday-2027');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await chapter('The organizer overview starts empty and updates as events and registrations come in.');
  await page.getByRole('link', { name: 'New event', exact: true }).click();
  await page.getByLabel('Event title').fill(title);
  await page.getByLabel('Category').fill('Open studio');
  await page.getByLabel('Description').fill('Meet the people behind Paper & Form and see how a publication takes shape.');
  await page.getByLabel('Starts', { exact: true }).fill('2027-08-21T10:00');
  await page.getByLabel('Ends', { exact: true }).fill('2027-08-21T15:00');
  await page.getByLabel('Venue or address').fill('Paper & Form Studio, Bengaluru');
  const banner = page.getByLabel('Banner image');
  if (process.env.TEST_LOCAL_UPLOAD === '1') {
    await page.locator('input[type=file]').first().setInputFiles('client/public/common-ground.webp');
    await expect(banner).toHaveValue(/^\/api\/v1\/public\/media\//);
  } else {
    await banner.fill('/common-ground.webp');
  }
  const bannerUrl = await banner.inputValue();
  await chapter('Set the date in the event timezone and enter the venue, contact and banner.');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page.getByRole('heading', { name: 'Event page', exact: true })).toBeVisible();
  const builder = page.url();
  const eventRoot = new URL(builder).pathname.replace(/\/builder$/, '');
  await page.getByLabel('Section type').selectOption('schedule');
  await page.getByRole('button', { name: 'Add section' }).click();
  await page.getByRole('button', { name: 'Move Schedule up' }).click();
  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByLabel('Item title').fill('10:00 · Doors open');
  await page.getByLabel('Item details').fill('Meet the studio team in the print room.');
  await chapter('Add a schedule and move it above About. The public page preview updates as you edit.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.', { exact: true })).toBeVisible();
  if (screenshotDir) await responsive(page, new URL(builder).pathname, 'Event page', 'builder');
  await page.getByRole('link', { name: 'Continue' }).click();
  await page.getByLabel('New field type').selectOption('dropdown');
  await page.getByRole('button', { name: 'Add field' }).click();
  await page.getByLabel('Field label').fill('Department');
  await page.getByLabel('Options, one per line').fill('Design\nEngineering\nOperations');
  await page.getByLabel('Required field').check();
  await chapter('Add a required Department dropdown. Full name and email are built in.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await page.getByLabel('Event capacity').fill('24');
  await page.getByRole('button', { name: 'Add ticket category' }).click();
  await page.getByLabel('Ticket name').fill('Open Studio Pass');
  await page.getByLabel('Ticket capacity').fill('24');
  await chapter('Set an event-wide capacity and a capacity for each free ticket category.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Review and publish' })).toBeVisible();
  await chapter('Preview the saved page before publishing. Draft links are private.');
  await page.getByRole('button', { name: 'Publish event', exact: true }).click();
  await expect(page.getByText('Event published.', { exact: true })).toBeVisible();
  const publicUrl = await page.getByRole('link', { name: 'Public page' }).getAttribute('href');
  assert.ok(publicUrl?.startsWith('/event/'));
  await anonymous.goto(base + publicUrl);
  await expect(anonymous.getByRole('heading', { name: title, exact: true })).toBeVisible();
  if (process.env.TEST_LOCAL_UPLOAD === '1') {
    const image = anonymous.locator(`img[src="${bannerUrl}"]`).first();
    await expect.poll(() => image.evaluate(element => element.naturalWidth)).toBeGreaterThan(0);
    console.log('Uploaded banner rendered in the public attendee page.');
  }
  await chapter('The public page is available at a shareable event URL.', anonymous);
  if (!videoDir) {
    const image = anonymous.locator('[data-cover-motion]');
    await expect.poll(() => image.evaluate(element => element.style.transform)).not.toBe('');
    const coverStart = await image.evaluate(element => element.style.transform);
    await anonymous.evaluate(() => window.scrollTo(0, 200));
    await expect.poll(() => image.evaluate(element => element.style.transform)).not.toBe(coverStart);
    const program = anonymous.getByRole('navigation', { name: 'Event program' });
    await program.getByRole('link', { name: 'Schedule' }).click();
    await expect.poll(async () => Math.abs((await program.boundingBox()).y)).toBeLessThan(8);
    await expect(program.getByRole('link', { name: 'Schedule' })).toHaveAttribute('aria-current', 'location');
    await anonymous.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => image.evaluate(element => element.style.transform)).toBe('');
    await anonymous.setViewportSize({ width: 390, height: 844 });
    await anonymous.goto(base + publicUrl);
    await anonymous.getByLabel('Jump to event section').selectOption({ label: 'Schedule' });
    await expect(anonymous).toHaveURL(/#program-/);
    assert.equal(await anonymous.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await anonymous.setViewportSize(size);
    await anonymous.goto(base + publicUrl);
  }
  await anonymous.getByRole('link', { name: 'Get a free ticket' }).click();
  await anonymous.getByLabel('Full name').fill('Ira Menon');
  await anonymous.getByLabel('Email address').fill('ira@attendee.test');
  await anonymous.getByLabel('Department').selectOption('Design');
  await chapter('An attendee chooses a ticket and answers the organizer’s questions.', anonymous);
  await anonymous.getByRole('button', { name: 'Confirm registration' }).click();
  await expect(anonymous.getByRole('heading', { name: 'You’re on the list.' })).toBeVisible();
  await chapter('The attendee receives a private registration reference after the seat is reserved.', anonymous);
  await page.goto(base + `${eventRoot}/participants`);
  await expect(page.getByText('Ira Menon', { exact: true })).toBeVisible();
  await page.getByText('Ira Menon', { exact: true }).click();
  await expect(page.getByText('Design', { exact: true })).toBeVisible();
  await chapter('The organizer sees the attendee, ticket, remaining seats and custom answers.');
  await page.getByRole('searchbox').fill('ira@attendee.test');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Ira Menon', { exact: true })).toBeVisible();
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const exported = await pendingDownload;
  const csv = await readFile(await exported.path(), 'utf8');
  assert.match(csv, /Department/);
  assert.match(csv, /Ira Menon/);
  assert.match(csv, /Design/);
  await chapter('Search for an attendee or filter by ticket and date. Export the filtered records as CSV.');
  assert.deepEqual(failures, []);
  console.log('Browser flow passed: signup, draft, page reorder, form, tickets, publish, registration, participant details and CSV.');
} finally {
  await context.close();
  await browser.close();
}

export function dateLabel(value: string | null, timeZone = 'Asia/Kolkata', withTime = false) {
  if (!value) return 'Date to be announced';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, day: 'numeric', month: 'short', year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } : {}),
  }).format(new Date(value));
}

export function dayParts(value: string, timeZone: string) {
  const date = new Date(value);
  return {
    day: new Intl.DateTimeFormat('en-GB', { timeZone, day: '2-digit' }).format(date),
    month: new Intl.DateTimeFormat('en-GB', { timeZone, month: 'short' }).format(date),
  };
}

export function toLocalTime(value: string | null, timeZone: string) {
  if (!value) return '';
  const tokens = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const parts = Object.fromEntries(tokens.map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function fromLocalTime(value: string, timeZone: string) {
  if (!value) return null;
  const target = Date.parse(value + 'Z');
  const options = [-86_400_000, 0, 86_400_000].map(offset => {
    const reference = new Date(target + offset).toISOString();
    const shift = Date.parse(toLocalTime(reference, timeZone) + 'Z') - Date.parse(reference);
    return new Date(target - shift).toISOString();
  }).filter(option => toLocalTime(option, timeZone) === value).sort();
  if (!options.length) throw new Error(`${value.replace('T', ' ')} does not exist in ${timeZone}. Choose a different time.`);
  return options[0];
}

export const timezones = [...new Set(['Asia/Kolkata', 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort();

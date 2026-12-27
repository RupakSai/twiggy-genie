const zone = 'Asia/Kolkata';
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const date = new Intl.DateTimeFormat('en-IN', { timeZone: zone, day: 'numeric', month: 'short', year: 'numeric' });
export const indiaDay = (value: Date) => day.format(value);
export const indiaClock = (value = new Date()) => clock.format(value);
export function indiaTime(value: string | Date) {
  const input = typeof value === 'string' ? value : indiaClock(value);
  const match = /^(\d{2}):(\d{2})$/.exec(input);
  if (!match) return '';
  return (Number(match[1]) % 12 || 12) + ':' + match[2] + (Number(match[1]) < 12 ? ' AM' : ' PM');
}
export function indiaTimestamp(value: Date | string) {
  const input = new Date(value);
  return date.format(input) + ' · ' + indiaTime(input);
}
export function nextOpening(value: string, nowClock: string = indiaClock()) {
  return (value > nowClock ? 'today' : 'tomorrow') + ' at ' + indiaTime(value);
}

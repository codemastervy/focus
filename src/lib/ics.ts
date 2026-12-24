import { addDays, type Exam, type Slot } from './plan';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const bytes = (s: string) => new TextEncoder().encode(s).length;
/** Lines over 75 bytes are folded, as the spec asks, without cutting a character in half. */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (bytes(cur + ch) > 75) {
      out.push(cur);
      cur = ' ';
    }
    cur += ch;
  }
  return [...out, cur].join('\r\n');
};
const compact = (d: string) => d.replace(/-/g, '');

/** A calendar file: each exam (with alerts the day before and an hour before) and one all-day note per study day. */
export function toIcs(exams: Exam[], schedule: Map<string, Slot[]>, focusMin: number, stamp = new Date()): string {
  const dt = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Focus//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Study plan'];
  const alarm = (text: string, trigger: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
  for (const e of exams) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@focus`, `DTSTAMP:${dt}`, `SUMMARY:${esc(`${e.subject} exam`)}`, ...(e.place ? [`LOCATION:${esc(e.place)}`] : []));
    if (e.time) lines.push(`DTSTART:${compact(e.date)}T${e.time.replace(':', '')}00`, 'DURATION:PT3H', ...alarm(`${e.subject} exam in an hour`, '-PT1H'));
    else lines.push(`DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(addDays(e.date, 1))}`);
    lines.push(...alarm(`${e.subject} exam tomorrow`, '-P1D'), 'END:VEVENT');
  }
  const name = (s: Slot) => {
    const e = exams.find((x) => x.id === s.examId);
    return `${e?.subject ?? 'Study'}: ${e?.topics.find((t) => t.id === s.topicId)?.name ?? 'revision'}`;
  };
  for (const [d, slots] of schedule)
    lines.push(
      'BEGIN:VEVENT',
      `UID:plan-${d}@focus`,
      `DTSTAMP:${dt}`,
      `DTSTART;VALUE=DATE:${compact(d)}`,
      `DTEND;VALUE=DATE:${compact(addDays(d, 1))}`,
      `SUMMARY:${esc(`Study: ${slots.length} x ${focusMin} min`)}`,
      `DESCRIPTION:${esc(slots.map(name).join('\n'))}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

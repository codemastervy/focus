import { addDays, key, parse, type Confidence, type Exam, type Session, type Settings } from './plan';
import { usePersisted } from './persist';

export interface Timer {
  phase: 'focus' | 'break';
  endsAt: number;
  /** Paused: ms left. */
  left: number | null;
  examId: string | null;
  topicId: string | null;
  minutes: number;
  /** The planned slot it was started from, ticked off when it's finished. */
  slot?: string;
}
export interface Data {
  version: 1;
  exams: Exam[];
  sessions: Session[];
  settings: Settings;
  /** Planned slots ticked off (see slotIds). */
  done: string[];
  timer: Timer | null;
}
export const empty = (): Data => ({ version: 1, exams: [], sessions: [], settings: { perDay: 3, daysOff: [], focusMin: 25, breakMin: 5, longBreakMin: 15 }, done: [], timer: null });

/** A real calendar date, in a year a planner could mean. */
export const isDay = (x: unknown): x is string => typeof x === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(x) && key(parse(x)) === x;
const isTime = (x: unknown): x is string => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
const between = (x: unknown, min: number, max: number, otherwise: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(Math.max(min, Math.min(max, x))) : otherwise);
const idOrNull = (x: unknown) => (typeof x === 'string' ? x : null);

/** Checks a backup (or what's stored) piece by piece. Throws a readable error if it can't be used. */
export function validate(x: unknown): Data {
  const d = x as Partial<Data> | null;
  if (!d || !Array.isArray(d.exams) || !Array.isArray(d.sessions) || !d.settings) throw new Error("That file isn't a Focus backup.");
  const base = empty().settings;
  const exams = d.exams.map((e): Exam => {
    if (typeof e?.id !== 'string' || typeof e.subject !== 'string') throw new Error('An exam in that file is damaged.');
    return {
      id: e.id,
      subject: e.subject,
      // earlier versions let an exam be saved with the date cleared: give it one, so it shows up to be fixed
      date: isDay(e.date) ? e.date : addDays(key(new Date()), 14),
      colour: between(e.colour, 0, 1000, 0),
      topics: (Array.isArray(e.topics) ? e.topics : []).filter((t) => typeof t?.id === 'string' && typeof t.name === 'string').map((t) => ({ id: t.id, name: t.name, confidence: between(t.confidence, 1, 3, 2) as Confidence })),
      ...(isTime(e.time) ? { time: e.time } : {}),
      ...(typeof e.place === 'string' && e.place ? { place: e.place } : {}),
    };
  });
  const t = d.timer;
  return {
    version: 1,
    exams,
    sessions: d.sessions.filter((s) => typeof s?.id === 'string' && isDay(s.date) && Number.isFinite(s.minutes) && s.minutes > 0).map((s) => ({ id: s.id, date: s.date, minutes: s.minutes, examId: idOrNull(s.examId), topicId: idOrNull(s.topicId) })),
    settings: {
      perDay: between(d.settings.perDay, 1, 12, base.perDay),
      daysOff: Array.isArray(d.settings.daysOff) ? d.settings.daysOff.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6) : [],
      focusMin: between(d.settings.focusMin, 5, 120, base.focusMin),
      breakMin: between(d.settings.breakMin, 1, 60, base.breakMin),
      longBreakMin: between(d.settings.longBreakMin, 1, 90, base.longBreakMin),
    },
    done: Array.isArray(d.done) ? d.done.filter((v) => typeof v === 'string') : [],
    timer: t && (t.phase === 'focus' || t.phase === 'break') && Number.isFinite(t.endsAt) && Number.isFinite(t.minutes) && t.minutes > 0 && (t.left === null || Number.isFinite(t.left)) ? t : null,
  };
}

export const useData = () => usePersisted('focus.v1', validate, empty);

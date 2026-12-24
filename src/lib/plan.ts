/**
 * Study planning: spread sessions over the days before each exam so the nearest exams and the
 * weakest topics get the most time, and nothing is left for the night before.
 */

export type Confidence = 1 | 2 | 3; // 1 = shaky, 2 = getting there, 3 = solid

export interface Topic {
  id: string;
  name: string;
  confidence: Confidence;
}

export interface Exam {
  id: string;
  subject: string;
  date: string; // YYYY-MM-DD
  /** "HH:MM", if known. */
  time?: string;
  place?: string;
  topics: Topic[];
  colour: number;
}

export interface Session {
  id: string;
  date: string;
  /** Focus minutes. */
  minutes: number;
  examId: string | null;
  topicId: string | null;
}

export interface Settings {
  /** Study sessions a day you can manage. */
  perDay: number;
  /** Days of the week you won't study (0 = Sunday). */
  daysOff: number[];
  focusMin: number;
  breakMin: number;
  /** A longer break after every 4 focus sessions. */
  longBreakMin: number;
}

export interface Slot {
  examId: string;
  topicId: string | null;
}

export const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parse = (k: string) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
export const addDays = (k: string, n: number) => {
  const d = parse(k);
  d.setDate(d.getDate() + n);
  return key(d);
};
export const daysUntil = (from: string, to: string) => Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000);

/** How much work an exam still needs: shaky topics count 3, getting-there 2, solid 1 (revision). */
export const need = (e: Exam) => (e.topics.length ? e.topics.reduce((s, t) => s + (4 - t.confidence), 0) : 3);

/** Furthest ahead the plan looks, in days. */
export const HORIZON = 366;

/**
 * Plan from `today` up to the last exam. An exam day starts with a light review of each exam that day, even on a day off; other slots
 * go to the exam with the highest pressure: remaining need divided by the study days left before it, and
 * by how many slots it already has that day (so a day mixes subjects). Within an exam, topics are rotated weakest first, so the same topic isn't
 * repeated until the others have had a turn.
 */
export function plan(exams: Exam[], today: string, s: Pick<Settings, 'perDay' | 'daysOff'>): Map<string, Slot[]> {
  const upcoming = exams.filter((e) => e.date >= today && daysUntil(today, e.date) <= HORIZON);
  const out = new Map<string, Slot[]>();
  if (!upcoming.length || s.perDay < 1) return out;
  const last = upcoming.map((e) => e.date).sort().at(-1)!;
  const studyDay = (d: string) => !s.daysOff.includes(parse(d).getDay());
  // study days from today up to (not including) each date, so "days left" is a subtraction
  const before = new Map<string, number>();
  for (let d = today, n = 0; d <= last; d = addDays(d, 1)) {
    before.set(d, n);
    if (studyDay(d)) n++;
  }
  const daysLeft = (from: string, exam: string) => before.get(exam)! - before.get(from)!;
  const remaining = new Map(upcoming.map((e) => [e.id, need(e) * 2])); // two sessions per point of need
  const queue = new Map(upcoming.map((e) => [e.id, [...e.topics].sort((a, b) => a.confidence - b.confidence || a.name.localeCompare(b.name))]));
  const used = new Map<string, number>(); // topic -> times given, for rotation

  for (let d = today; d <= last; d = addDays(d, 1)) {
    const slots: Slot[] = [];
    const examsToday = upcoming.filter((e) => e.date === d).length;
    if (!studyDay(d) && !examsToday) continue;
    for (let i = 0; i < (studyDay(d) ? Math.max(s.perDay, examsToday) : examsToday); i++) {
      const live = upcoming.filter((e) => (e.date > d && i < s.perDay) || (e.date === d && !slots.some((x) => x.examId === e.id)));
      if (!live.length) break;
      // exam day: the first slots are a review of each exam that day; otherwise need per day left, damped by how many
      // slots the exam already has today so subjects mix rather than one taking the whole day
      const already = (e: Exam) => slots.filter((x) => x.examId === e.id).length;
      const pressure = (e: Exam) => (e.date === d ? Infinity : (remaining.get(e.id)! + 1) / Math.max(1, daysLeft(d, e.date)) / (1 + already(e)));
      const pick = [...live].sort((a, b) => pressure(b) - pressure(a) || a.date.localeCompare(b.date))[0]!;
      const topics = queue.get(pick.id)!;
      let topic: Topic | null = null;
      if (topics.length) {
        // weakest-first rotation: weighted so shaky topics come round more often
        const pool = topics.flatMap((t) => Array<Topic>(4 - t.confidence).fill(t));
        topic = [...pool].sort((a, b) => (used.get(a.id) ?? 0) / (4 - a.confidence) - (used.get(b.id) ?? 0) / (4 - b.confidence) || a.confidence - b.confidence)[0]!;
        used.set(topic.id, (used.get(topic.id) ?? 0) + 1);
      }
      remaining.set(pick.id, Math.max(0, remaining.get(pick.id)! - 1));
      slots.push({ examId: pick.id, topicId: pick.date === d ? null : (topic?.id ?? null) }); // exam day: general review
    }
    if (slots.length) out.set(d, slots);
  }
  return out;
}

/** Names for a day's slots that stay with the topic when the plan is redrawn, so a tick doesn't jump to another one. */
export function slotIds(date: string, slots: Slot[]): string[] {
  const seen = new Map<string, number>();
  return slots.map((s) => {
    const base = `${date}|${s.examId}|${s.topicId ?? ''}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}|${n}`;
  });
}

/** Break after a focus session: a longer one after every fourth that day. */
export const breakAfter = (sessionsToday: number, s: Pick<Settings, 'breakMin' | 'longBreakMin'>) => (sessionsToday > 0 && sessionsToday % 4 === 0 ? s.longBreakMin : s.breakMin);

/** How ready each exam looks from 0 to 100: shaky topics count nothing, getting-there half, solid all. */
export const readiness = (e: Exam) => (e.topics.length ? Math.round((e.topics.reduce((s, t) => s + (t.confidence - 1) / 2, 0) / e.topics.length) * 100) : null);

/** Minutes studied per topic of an exam, most first. */
export function minutesByTopic(e: Exam, sessions: Session[]) {
  return e.topics.map((t) => ({ topic: t, minutes: sessions.filter((s) => s.topicId === t.id).reduce((n, s) => n + s.minutes, 0) })).sort((a, b) => b.minutes - a.minutes);
}

/** Minutes studied per exam (and unassigned) over sessions. */
export function minutesBy(sessions: Session[], from?: string): Map<string | null, number> {
  const m = new Map<string | null, number>();
  for (const s of sessions) if (!from || s.date >= from) m.set(s.examId, (m.get(s.examId) ?? 0) + s.minutes);
  return m;
}

/** Days in a row (ending today or yesterday) with at least one focus session. */
export function studyStreak(sessions: Session[], today: string): number {
  const days = new Set(sessions.map((s) => s.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** "2h 05m" / "45m". */
export const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m` : `${Math.round(min)}m`);

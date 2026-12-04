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

/**
 * Plan from `today` up to the last exam. An exam day starts with a light review of that exam; other slots
 * go to the exam with the highest pressure: remaining need divided by the study days left before it, and
 * by how many slots it already has that day (so a day mixes subjects). Within an exam, topics are rotated weakest first, so the same topic isn't
 * repeated until the others have had a turn.
 */
export function plan(exams: Exam[], today: string, s: Pick<Settings, 'perDay' | 'daysOff'>): Map<string, Slot[]> {
  const upcoming = exams.filter((e) => e.date >= today);
  const out = new Map<string, Slot[]>();
  if (!upcoming.length || s.perDay < 1) return out;
  const last = upcoming.map((e) => e.date).sort().at(-1)!;
  const studyDay = (d: string) => !s.daysOff.includes(parse(d).getDay());
  const daysLeft = (from: string, exam: string) => {
    let n = 0;
    for (let d = from; d < exam; d = addDays(d, 1)) if (studyDay(d)) n++;
    return n;
  };
  const remaining = new Map(upcoming.map((e) => [e.id, need(e) * 2])); // two sessions per point of need
  const queue = new Map(upcoming.map((e) => [e.id, [...e.topics].sort((a, b) => a.confidence - b.confidence || a.name.localeCompare(b.name))]));
  const used = new Map<string, number>(); // topic -> times given, for rotation

  for (let d = today; d <= last; d = addDays(d, 1)) {
    if (!studyDay(d)) continue;
    const slots: Slot[] = [];
    for (let i = 0; i < s.perDay; i++) {
      const live = upcoming.filter((e) => e.date > d || (e.date === d && !slots.some((x) => x.examId === e.id) && i === 0));
      if (!live.length) break;
      // exam day: the first slot is a review of that exam; otherwise need per day left, damped by how many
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

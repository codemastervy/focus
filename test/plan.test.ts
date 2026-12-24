import { describe, expect, it } from 'vitest';
import { breakAfter, minutesByTopic, readiness, slotIds, addDays, hm, minutesBy, need, plan, studyStreak, type Exam, type Session } from '../src/lib/plan';
import { toIcs } from '../src/lib/ics';
import { validate } from '../src/lib/store';

const T = '2026-12-04'; // Friday
const exam = (id: string, date: string, topics: [string, 1 | 2 | 3][]): Exam => ({ id, subject: id, date, colour: 0, topics: topics.map(([name, confidence]) => ({ id: `${id}-${name}`, name, confidence })) });
const all = (p: ReturnType<typeof plan>) => [...p.values()].flat();

describe('planning', () => {
  it('stops at the last exam and gives exam day only a review', () => {
    const p = plan([exam('maths', addDays(T, 5), [['algebra', 1], ['graphs', 3]])], T, { perDay: 2, daysOff: [] });
    expect([...p.keys()]).toEqual([T, addDays(T, 1), addDays(T, 2), addDays(T, 3), addDays(T, 4), addDays(T, 5)]);
    expect(p.get(addDays(T, 5))).toEqual([{ examId: 'maths', topicId: null }]);
  });
  it('gives shaky topics more sessions than solid ones', () => {
    const p = plan([exam('maths', addDays(T, 8), [['algebra', 1], ['graphs', 3], ['stats', 2]])], T, { perDay: 3, daysOff: [] });
    const count = (t: string) => all(p).filter((s) => s.topicId === `maths-${t}`).length;
    expect(count('algebra')).toBeGreaterThan(count('stats'));
    expect(count('stats')).toBeGreaterThan(count('graphs'));
    expect(count('graphs')).toBeGreaterThan(0);
  });
  it('the nearer exam gets the time first, the later one is not forgotten', () => {
    const p = plan([exam('soon', addDays(T, 3), [['a', 1], ['b', 1]]), exam('later', addDays(T, 14), [['c', 1], ['d', 2]])], T, { perDay: 2, daysOff: [] });
    const firstDays = [T, addDays(T, 1), addDays(T, 2)].flatMap((d) => p.get(d)!);
    expect(firstDays.filter((s) => s.examId === 'soon').length).toBeGreaterThan(firstDays.length / 2);
    expect(all(p).filter((s) => s.examId === 'later').length).toBeGreaterThan(8);
  });
  it('mixes subjects within a day, and reviews on exam morning', () => {
    const p = plan([exam('soon', addDays(T, 5), [['a', 1], ['b', 1], ['c', 2]]), exam('later', addDays(T, 9), [['d', 1], ['e', 2]])], T, { perDay: 3, daysOff: [] });
    expect(new Set(p.get(T)!.map((s) => s.examId))).toEqual(new Set(['soon', 'later']));
    expect(p.get(addDays(T, 5))![0]).toEqual({ examId: 'soon', topicId: null });
    expect(p.get(addDays(T, 5))!.slice(1).every((s) => s.examId === 'later')).toBe(true);
  });
  it('skips days off and past exams', () => {
    const p = plan([exam('old', addDays(T, -1), [['x', 1]]), exam('maths', addDays(T, 7), [['a', 1]])], T, { perDay: 1, daysOff: [0, 6] });
    expect(p.has('2026-12-05')).toBe(false); // Saturday
    expect(p.has('2026-12-06')).toBe(false); // Sunday
    expect(all(p).every((s) => s.examId === 'maths')).toBe(true);
  });
  it('counts need from topics', () => {
    expect(need(exam('x', T, [['a', 1], ['b', 3]]))).toBe(4);
    expect(need(exam('x', T, []))).toBe(3);
  });
});

describe('tracking', () => {
  const s = (date: string, minutes: number, examId: string | null): Session => ({ id: date + minutes, date, minutes, examId, topicId: null });
  it('adds up minutes per exam', () => {
    const m = minutesBy([s(T, 25, 'a'), s(T, 25, 'a'), s(addDays(T, -9), 50, 'b'), s(T, 10, null)], addDays(T, -6));
    expect(m.get('a')).toBe(50);
    expect(m.get('b')).toBeUndefined();
    expect(m.get(null)).toBe(10);
  });
  it('counts a study streak', () => {
    expect(studyStreak([s(T, 25, null), s(addDays(T, -1), 25, null), s(addDays(T, -3), 25, null)], T)).toBe(2);
    expect(studyStreak([s(addDays(T, -1), 25, null)], T)).toBe(1);
    expect(studyStreak([], T)).toBe(0);
  });
  it('formats time', () => {
    expect(hm(45)).toBe('45m');
    expect(hm(125)).toBe('2h 05m');
  });
});

describe('planning edge cases', () => {
  const ex = (id: string, date: string, topics: Exam['topics'] = []): Exam => ({ id, subject: id, date, topics, colour: 0 });
  it('stays quick with an exam absurdly far away', () => {
    const t0 = performance.now();
    expect(plan([ex('a', '2099-12-31')], '2026-12-04', { perDay: 12, daysOff: [] }).size).toBe(0);
    plan([ex('a', '2027-12-01'), ex('b', '2027-11-01')], '2026-12-04', { perDay: 12, daysOff: [] });
    expect(performance.now() - t0).toBeLessThan(1000);
  });
  it('reviews every exam on a day with two, and on a day off', () => {
    const two = plan([ex('a', '2026-12-05'), ex('b', '2026-12-05')], '2026-12-05', { perDay: 1, daysOff: [6] }); // a Saturday
    expect(two.get('2026-12-05')!.map((s) => s.examId).sort()).toEqual(['a', 'b']);
  });
  it('names slots by topic, so ticks follow the topic when the plan changes', () => {
    const a = { examId: 'e', topicId: 't1' };
    const b = { examId: 'e', topicId: 't2' };
    const before = slotIds('2026-12-04', [a, b, a]);
    expect(new Set(before).size).toBe(3);
    expect(slotIds('2026-12-04', [b, a])).toEqual([before[1], before[0]]);
  });
  it('gives a longer break after every fourth session', () => {
    expect([1, 2, 3, 4, 5, 8].map((n) => breakAfter(n, { breakMin: 5, longBreakMin: 20 }))).toEqual([5, 5, 5, 20, 5, 20]);
  });
  it('scores readiness and time per topic', () => {
    const e = ex('a', '2026-12-10', [{ id: 'x', name: 'X', confidence: 1 }, { id: 'y', name: 'Y', confidence: 3 }]);
    expect(readiness(e)).toBe(50);
    expect(readiness(ex('b', '2026-12-10'))).toBeNull();
    expect(minutesByTopic(e, [{ id: '1', date: '2026-12-04', minutes: 25, examId: 'a', topicId: 'y' }]).map((t) => [t.topic.id, t.minutes])).toEqual([['y', 25], ['x', 0]]);
  });
});

describe('calendar export', () => {
  it('has timed exams with alerts, and what to study each day', () => {
    const e: Exam = { id: 'a', subject: 'Maths; stats', date: '2026-12-06', time: '09:30', place: 'Room 1, Block B', topics: [{ id: 't', name: 'Limits', confidence: 1 }], colour: 0 };
    const text = toIcs([e], plan([e], '2026-12-05', { perDay: 1, daysOff: [] }), 25, new Date('2026-12-04T00:00:00Z'));
    expect(text).toContain('DTSTART:20261206T093000');
    expect(text).toContain('SUMMARY:Maths\\; stats exam');
    expect(text).toContain('LOCATION:Room 1\\, Block B');
    expect(text).toContain('DESCRIPTION:Maths\\; stats: Limits');
    expect(text.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});

describe('backups', () => {
  const good = { exams: [{ id: 'a', subject: 'Maths', date: '2026-12-10', topics: [{ id: 't', name: 'x', confidence: 9 }], colour: 1 }], sessions: [], settings: {} };
  it('fills gaps and pulls numbers back into range', () => {
    const d = validate({ ...good, settings: { perDay: 9999, focusMin: 'x' }, timer: { phase: 'focus' } });
    expect(d.settings).toMatchObject({ perDay: 12, focusMin: 25, longBreakMin: 15 });
    expect(d.exams[0]!.topics[0]!.confidence).toBe(3);
    expect(d.timer).toBeNull();
  });
  it('refuses the wrong file, and gives an exam with an impossible date a new one', () => {
    expect(() => validate({})).toThrow("isn't a Focus backup");
    expect(() => validate({ ...good, exams: [{ id: 1 }] })).toThrow('damaged');
    for (const date of ['', '2026-02-30', '20270-01-01', '9999-12-31']) expect(validate({ ...good, exams: [{ ...good.exams[0], date }] }).exams[0]!.date).toMatch(/^20\d\d-\d\d-\d\d$/);
  });
});

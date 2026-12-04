import { describe, expect, it } from 'vitest';
import { addDays, hm, minutesBy, need, plan, studyStreak, type Exam, type Session } from '../src/lib/plan';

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

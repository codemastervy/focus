import { useEffect, useRef, useState } from 'react';
import { addDays, daysUntil, hm, key, minutesBy, parse, plan, studyStreak, type Confidence, type Exam, type Session, type Settings, type Slot } from './lib/plan';

interface Timer {
  phase: 'focus' | 'break';
  endsAt: number;
  /** Paused: ms left. */
  left: number | null;
  examId: string | null;
  topicId: string | null;
  minutes: number;
}
interface Data {
  version: 1;
  exams: Exam[];
  sessions: Session[];
  settings: Settings;
  /** Slots ticked off: "date|index". */
  done: string[];
  timer: Timer | null;
}
const KEY = 'focus.v1';
const COLOURS = ['#2f4f8a', '#8a4b2f', '#2e6b3f', '#6b3f8c', '#8a7a2f', '#2f7a7a'];
const CONF: Record<Confidence, string> = { 1: 'Shaky', 2: 'Getting there', 3: 'Solid' };
const btn = 'h-11 rounded-lg px-4 font-medium';
const primary = `${btn} bg-accent text-paper font-semibold`;
const ghost = `${btn} border border-line hover:border-accent`;
const field = 'mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3';
const empty: Data = { version: 1, exams: [], sessions: [], settings: { perDay: 3, daysOff: [], focusMin: 25, breakMin: 5 }, done: [], timer: null };

function validate(x: unknown): Data {
  const d = x as Data;
  if (!d || !Array.isArray(d.exams) || !Array.isArray(d.sessions) || !d.settings) throw new Error("That file isn't a Focus backup.");
  return { ...empty, ...d };
}
function useData() {
  const [data, setData] = useState<Data>(() => {
    try {
      return validate(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    } catch {
      return empty;
    }
  });
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
  }, [data]);
  return [data, setData] as const;
}
function useNow(ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = [660, 880, 990][i]!;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.45);
    });
  } catch {
    /* no audio */
  }
}
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Tab = 'today' | 'plan' | 'exams' | 'stats';

export function App() {
  const [data, setData] = useData();
  const now = useNow(1000);
  const today = key(new Date(now));
  const [tab, setTab] = useState<Tab>(data.exams.length ? 'today' : 'exams');
  const schedule = plan(data.exams, today, data.settings);
  const exam = (id: string | null) => data.exams.find((e) => e.id === id);
  const topic = (s: { examId: string | null; topicId: string | null }) => exam(s.examId)?.topics.find((t) => t.id === s.topicId);

  // Timer: finish phases even if the tab was closed, chime and notify when one ends.
  const t = data.timer;
  const left = t ? (t.left ?? t.endsAt - now) : 0;
  useEffect(() => {
    if (!t || t.left !== null || t.endsAt > now) return;
    chime();
    const label = t.phase === 'focus' ? 'Focus done. Take a break.' : 'Break over. Back to it?';
    if ('Notification' in window && Notification.permission === 'granted') new Notification(label);
    setData((d) => {
      if (!d.timer) return d;
      if (d.timer.phase === 'focus') {
        const s: Session = { id: crypto.randomUUID(), date: key(new Date(d.timer.endsAt)), minutes: d.timer.minutes, examId: d.timer.examId, topicId: d.timer.topicId };
        return { ...d, sessions: [...d.sessions, s], timer: { ...d.timer, phase: 'break', minutes: d.settings.breakMin, endsAt: d.timer.endsAt + d.settings.breakMin * 60_000, left: null } };
      }
      return { ...d, timer: null };
    });
  }, [t, now, setData]);
  useEffect(() => {
    document.title = t ? `${Math.floor(Math.max(0, left) / 60_000)}:${String(Math.floor((Math.max(0, left) % 60_000) / 1000)).padStart(2, '0')} · ${t.phase === 'focus' ? 'Focus' : 'Break'}` : 'Focus';
  }, [t, left]);
  const start = (examId: string | null, topicId: string | null) => {
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
    setData((d) => ({ ...d, timer: { phase: 'focus', endsAt: Date.now() + d.settings.focusMin * 60_000, left: null, examId, topicId, minutes: d.settings.focusMin } }));
    setTab('today');
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6 sm:pb-16">
      <header className="flex items-center justify-between gap-3 py-4">
        <h1 className="text-3xl font-bold tracking-tight">Focus</h1>
        <nav className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-card pb-[env(safe-area-inset-bottom)] sm:static sm:gap-1 sm:border-0 sm:bg-transparent sm:pb-0">
          {(['today', 'plan', 'exams', 'stats'] as Tab[]).map((x) => (
            <button key={x} onClick={() => setTab(x)} className={`h-14 flex-1 px-3 text-sm font-medium capitalize sm:h-10 sm:flex-none sm:rounded-lg ${tab === x ? 'text-accent sm:bg-accent-soft' : 'text-muted hover:text-ink'}`}>
              {x}
            </button>
          ))}
        </nav>
      </header>

      {t && (
        <TimerCard
          t={t}
          left={left}
          label={[exam(t.examId)?.subject, topic(t)?.name].filter(Boolean).join(' · ') || 'Free study'}
          onPause={() => setData((d) => (d.timer ? { ...d, timer: d.timer.left !== null ? { ...d.timer, endsAt: Date.now() + d.timer.left, left: null } : { ...d.timer, left: d.timer.endsAt - Date.now() } } : d))}
          onStop={() =>
            setData((d) => {
              if (!d.timer) return d;
              // stopping a focus early still logs the minutes done, if at least one
              const done = d.timer.phase === 'focus' ? Math.floor((d.timer.minutes * 60_000 - (d.timer.left ?? d.timer.endsAt - Date.now())) / 60_000) : 0;
              const sessions = done >= 1 ? [...d.sessions, { id: crypto.randomUUID(), date: key(new Date()), minutes: done, examId: d.timer.examId, topicId: d.timer.topicId }] : d.sessions;
              return { ...d, sessions, timer: null };
            })
          }
        />
      )}

      {tab === 'today' && <Today data={data} setData={setData} today={today} slots={schedule.get(today) ?? []} exam={exam} topic={topic} start={start} running={!!t} />}
      {tab === 'plan' && <PlanView data={data} setData={setData} schedule={schedule} today={today} exam={exam} topic={topic} />}
      {tab === 'exams' && <Exams data={data} setData={setData} today={today} />}
      {tab === 'stats' && <Stats data={data} today={today} exam={exam} />}
    </div>
  );
}

function TimerCard({ t, left, label, onPause, onStop }: { t: Timer; left: number; label: string; onPause: () => void; onStop: () => void }) {
  const l = Math.max(0, left);
  const total = t.minutes * 60_000;
  return (
    <section className={`mb-6 flex flex-wrap items-center gap-5 rounded-2xl p-5 ${t.phase === 'focus' ? 'bg-accent text-paper' : 'border border-line bg-card'}`}>
      <div className="relative size-24 shrink-0">
        <svg viewBox="0 0 36 36" className="size-24 -rotate-90">
          <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
          <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray={`${(1 - l / total) * 100.5} 100.5`} strokeLinecap="round" />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-xl font-semibold tabular-nums">
          {Math.floor(l / 60_000)}:{String(Math.floor((l % 60_000) / 1000)).padStart(2, '0')}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm opacity-80">{t.phase === 'focus' ? (t.left !== null ? 'Paused' : 'Focusing on') : 'Break'}</p>
        <p className="truncate text-xl font-semibold">{t.phase === 'focus' ? label : 'Stand up, drink some water.'}</p>
      </div>
      <div className="flex gap-2">
        <button onClick={onPause} className={`${btn} ${t.phase === 'focus' ? 'bg-paper/15' : 'border border-line'}`}>
          {t.left !== null ? 'Resume' : 'Pause'}
        </button>
        <button onClick={onStop} className={`${btn} ${t.phase === 'focus' ? 'bg-paper/15' : 'border border-line'}`}>
          {t.phase === 'focus' ? 'Stop' : 'Skip break'}
        </button>
      </div>
    </section>
  );
}

function Today({ data, setData, today, slots, exam, topic, start, running }: { data: Data; setData: ReturnType<typeof useData>[1]; today: string; slots: Slot[]; exam: (id: string | null) => Exam | undefined; topic: (s: Slot) => Exam['topics'][number] | undefined; start: (e: string | null, t: string | null) => void; running: boolean }) {
  const upcoming = data.exams.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const todayMin = data.sessions.filter((s) => s.date === today).reduce((a, s) => a + s.minutes, 0);
  if (!data.exams.length) return <p className="text-muted">Add your exams first (Exams tab), and Focus plans your study.</p>;
  return (
    <div className="space-y-6">
      <ul className="flex gap-3 overflow-x-auto pb-1">
        {upcoming.map((e) => {
          const n = daysUntil(today, e.date);
          return (
            <li key={e.id} className="min-w-36 rounded-xl border border-line bg-card p-4">
              <span className="block size-2 rounded-full" style={{ background: COLOURS[e.colour % COLOURS.length] }} />
              <p className="mt-2 font-medium">{e.subject}</p>
              <p className={`text-2xl font-semibold ${n <= 3 ? 'text-late' : ''}`}>{n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days`}</p>
            </li>
          );
        })}
      </ul>
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">Today's plan</h2>
          <span className="text-sm text-muted">{hm(todayMin)} studied today</span>
        </div>
        {slots.length === 0 ? (
          <p className="text-muted">{data.settings.daysOff.includes(parse(today).getDay()) ? 'A day off. Enjoy it.' : 'Nothing planned today.'}</p>
        ) : (
          <ul className="space-y-2">
            {slots.map((s, i) => {
              const e = exam(s.examId)!;
              const tp = topic(s);
              const id = `${today}|${i}`;
              const ticked = data.done.includes(id);
              return (
                <li key={id} className={`flex items-center gap-3 rounded-xl border p-3 ${ticked ? 'border-line opacity-60' : 'border-line bg-card'}`}>
                  <input type="checkbox" checked={ticked} onChange={() => setData((d) => ({ ...d, done: ticked ? d.done.filter((x) => x !== id) : [...d.done, id] }))} className="size-5 accent-[var(--color-accent)]" aria-label={`Done: ${e.subject}`} />
                  <span className="h-8 w-1 rounded-full" style={{ background: COLOURS[e.colour % COLOURS.length] }} />
                  <span className="min-w-0 flex-1">
                    <span className={`block font-medium ${ticked ? 'line-through' : ''}`}>{tp?.name ?? (e.date === today ? 'Light review before the exam' : 'Past papers / general revision')}</span>
                    <span className="text-sm text-muted">
                      {e.subject}
                      {tp && ` · ${CONF[tp.confidence].toLowerCase()}`}
                    </span>
                  </span>
                  {!running && !ticked && (
                    <button onClick={() => start(s.examId, s.topicId)} className="h-10 rounded-lg border border-line px-3 text-sm hover:border-accent">
                      Start {data.settings.focusMin}m
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {!running && (
        <button onClick={() => start(null, null)} className={ghost}>
          Start a free focus session
        </button>
      )}
    </div>
  );
}

function PlanView({ data, setData, schedule, today, exam, topic }: { data: Data; setData: ReturnType<typeof useData>[1]; schedule: Map<string, Slot[]>; today: string; exam: (id: string | null) => Exam | undefined; topic: (s: Slot) => Exam['topics'][number] | undefined }) {
  const days = [...schedule.entries()];
  const examOn = (d: string) => data.exams.filter((e) => e.date === d);
  return (
    <div className="space-y-4">
      <Settings data={data} setData={setData} />
      {days.length === 0 ? (
        <p className="text-muted">No upcoming exams to plan for.</p>
      ) : (
        <ol className="space-y-2">
          {days.map(([d, slots]) => (
            <li key={d} className="grid grid-cols-[5.5rem_1fr] gap-3 rounded-xl border border-line bg-card p-3">
              <div>
                <p className="font-medium">{d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : parse(d).toLocaleDateString(undefined, { weekday: 'short' })}</p>
                <p className="text-sm text-muted">{parse(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</p>
              </div>
              <div className="space-y-1">
                {examOn(d).map((e) => (
                  <p key={e.id} className="text-sm font-semibold text-late">
                    Exam: {e.subject}
                  </p>
                ))}
                <ul className="flex flex-wrap gap-1">
                  {slots.map((s, i) => {
                    const e = exam(s.examId)!;
                    return (
                      <li key={i} className="rounded-md px-2 py-1 text-sm" style={{ background: `${COLOURS[e.colour % COLOURS.length]}22` }}>
                        <b className="font-medium">{e.subject}</b>
                        {topic(s) ? `: ${topic(s)!.name}` : e.date === d ? ': review' : ': revision'}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Settings({ data, setData }: { data: Data; setData: ReturnType<typeof useData>[1] }) {
  const set = (p: Partial<Settings>) => setData((d) => ({ ...d, settings: { ...d.settings, ...p } }));
  const s = data.settings;
  return (
    <details className="rounded-xl border border-line bg-card p-4">
      <summary className="cursor-pointer font-medium">
        {s.perDay} sessions a day of {s.focusMin} minutes{s.daysOff.length ? `, ${s.daysOff.length} day${s.daysOff.length === 1 ? '' : 's'} off a week` : ''}
      </summary>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Sessions a day
          <input type="number" min={1} max={12} value={s.perDay} onChange={(e) => set({ perDay: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })} className={field} />
        </label>
        <label className="text-sm font-medium">
          Focus minutes
          <input type="number" min={5} max={120} value={s.focusMin} onChange={(e) => set({ focusMin: Math.max(5, Math.min(120, Number(e.target.value) || 25)) })} className={field} />
        </label>
        <label className="text-sm font-medium">
          Break minutes
          <input type="number" min={1} max={60} value={s.breakMin} onChange={(e) => set({ breakMin: Math.max(1, Math.min(60, Number(e.target.value) || 5)) })} className={field} />
        </label>
      </div>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium">Days off</legend>
        <div className="flex flex-wrap gap-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button key={d} type="button" aria-pressed={s.daysOff.includes(d)} onClick={() => set({ daysOff: s.daysOff.includes(d) ? s.daysOff.filter((x) => x !== d) : [...s.daysOff, d] })} className={`h-10 w-12 rounded-lg text-sm ${s.daysOff.includes(d) ? 'bg-accent text-paper' : 'border border-line'}`}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]}
            </button>
          ))}
        </div>
      </fieldset>
    </details>
  );
}

function Exams({ data, setData, today }: { data: Data; setData: ReturnType<typeof useData>[1]; today: string }) {
  const [editing, setEditing] = useState<Exam | null>(null);
  const sorted = [...data.exams].sort((a, b) => a.date.localeCompare(b.date));
  const save = (e: Exam) => {
    setData((d) => ({ ...d, exams: d.exams.some((x) => x.id === e.id) ? d.exams.map((x) => (x.id === e.id ? e : x)) : [...d.exams, e] }));
    setEditing(null);
  };
  return (
    <div className="space-y-4">
      {sorted.length === 0 && !editing && (
        <section className="max-w-xl rounded-2xl border border-line bg-card p-6">
          <h2 className="text-xl font-semibold">Exams coming up?</h2>
          <p className="mt-1 text-muted">Add each exam and its topics, and say how confident you feel about each. Focus spreads your study over the days you have, weakest topics and nearest exams first.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => setEditing(blank(data.exams.length, today))} className={primary}>
              Add an exam
            </button>
            <button onClick={() => setData((d) => ({ ...d, exams: example(today) }))} className={ghost}>
              Try an example
            </button>
          </div>
        </section>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {sorted.map((e) => (
          <li key={e.id}>
            <button onClick={() => setEditing(e)} className={`w-full rounded-xl border border-line bg-card p-4 text-left hover:border-accent ${e.date < today ? 'opacity-50' : ''}`}>
              <div className="flex items-center gap-2">
                <span className="size-3 rounded-full" style={{ background: COLOURS[e.colour % COLOURS.length] }} />
                <h3 className="font-semibold">{e.subject}</h3>
                <span className="ml-auto text-sm text-muted">{parse(e.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              </div>
              <p className="mt-2 text-sm text-muted">
                {e.topics.length} topics · {e.topics.filter((t) => t.confidence === 1).length} shaky · {e.topics.filter((t) => t.confidence === 3).length} solid
              </p>
            </button>
          </li>
        ))}
      </ul>
      {sorted.length > 0 && !editing && (
        <button onClick={() => setEditing(blank(data.exams.length, today))} className={ghost}>
          + Exam
        </button>
      )}
      {editing && (
        <ExamForm
          e={editing}
          onSave={save}
          onCancel={() => setEditing(null)}
          onDelete={() => {
            if (!confirm(`Delete ${editing.subject}?`)) return;
            setData((d) => ({ ...d, exams: d.exams.filter((x) => x.id !== editing.id) }));
            setEditing(null);
          }}
          isNew={!data.exams.some((x) => x.id === editing.id)}
        />
      )}
      <section className="flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm">
        <span className="text-muted">Saved in this browser.</span>
        <button onClick={() => download(`focus-backup-${today}.json`, JSON.stringify({ ...data, timer: null }))} className="h-9 rounded-lg border border-line px-3">
          Back up
        </button>
        <label className="flex h-9 cursor-pointer items-center rounded-lg border border-line px-3">
          Restore…
          <input
            type="file"
            accept=".json"
            className="sr-only"
            onChange={async (ev) => {
              const f = ev.target.files?.[0];
              ev.target.value = '';
              if (!f) return;
              try {
                const d = validate(JSON.parse(await f.text()));
                if (confirm(`Replace everything with this backup (${d.exams.length} exams)?`)) setData(d);
              } catch (err) {
                alert(err instanceof SyntaxError ? "That file isn't a Focus backup." : (err as Error).message);
              }
            }}
          />
        </label>
      </section>
    </div>
  );
}

const blank = (n: number, today: string): Exam => ({ id: crypto.randomUUID(), subject: '', date: addDays(today, 14), topics: [], colour: n % COLOURS.length });

function ExamForm({ e, onSave, onCancel, onDelete, isNew }: { e: Exam; onSave: (e: Exam) => void; onCancel: () => void; onDelete: () => void; isNew: boolean }) {
  const [x, setX] = useState(e);
  const [topicText, setTopicText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const addTopics = () => {
    // several at once: one per line or comma separated
    const names = topicText.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    setX((v) => ({ ...v, topics: [...v.topics, ...names.map((name) => ({ id: crypto.randomUUID(), name, confidence: 2 as Confidence }))] }));
    setTopicText('');
    ref.current?.focus();
  };
  return (
    <section className="space-y-4 rounded-2xl border border-accent bg-card p-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
        <label className="text-sm font-medium">
          Subject
          <input autoFocus={isNew} value={x.subject} onChange={(ev) => setX({ ...x, subject: ev.target.value })} placeholder="Biology 101" className={field} />
        </label>
        <label className="text-sm font-medium">
          Exam date
          <input type="date" value={x.date} onChange={(ev) => setX({ ...x, date: ev.target.value })} className={field} />
        </label>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Topics, and how you feel about each</p>
        <ul className="space-y-1">
          {x.topics.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <input value={t.name} onChange={(ev) => setX({ ...x, topics: x.topics.map((y) => (y.id === t.id ? { ...y, name: ev.target.value } : y)) })} className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-paper px-3" aria-label="Topic" />
              <div className="inline-flex rounded-lg border border-line p-0.5">
                {([1, 2, 3] as Confidence[]).map((c) => (
                  <button key={c} type="button" onClick={() => setX({ ...x, topics: x.topics.map((y) => (y.id === t.id ? { ...y, confidence: c } : y)) })} className={`h-9 rounded-md px-2 text-xs sm:text-sm ${t.confidence === c ? (c === 1 ? 'bg-late text-paper' : 'bg-accent text-paper') : ''}`}>
                    {CONF[c]}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setX({ ...x, topics: x.topics.filter((y) => y.id !== t.id) })} className="size-9 text-muted hover:text-late" aria-label={`Remove ${t.name}`}>
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input
            ref={ref}
            value={topicText}
            onChange={(ev) => setTopicText(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                addTopics();
              }
            }}
            placeholder="Add topics (comma separated)"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-paper px-3"
          />
          <button type="button" onClick={addTopics} className="h-10 rounded-lg border border-line px-3 text-sm">
            Add
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => (x.subject.trim() ? onSave({ ...x, subject: x.subject.trim(), topics: x.topics.filter((t) => t.name.trim()) }) : undefined)} className={primary}>
          Save
        </button>
        <button onClick={onCancel} className={`${btn} text-muted`}>
          Cancel
        </button>
        {!isNew && (
          <button onClick={onDelete} className={`${btn} ml-auto text-late hover:bg-late-soft`}>
            Delete exam
          </button>
        )}
      </div>
    </section>
  );
}

function Stats({ data, today, exam }: { data: Data; today: string; exam: (id: string | null) => Exam | undefined }) {
  const week = minutesBy(data.sessions, addDays(today, -6));
  const all = minutesBy(data.sessions);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const perDay = days.map((d) => data.sessions.filter((s) => s.date === d).reduce((a, s) => a + s.minutes, 0));
  const max = Math.max(60, ...perDay);
  const weekTotal = [...week.values()].reduce((a, b) => a + b, 0);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">Last two weeks</h2>
        <p className="text-sm text-muted">
          {hm(weekTotal)} in the last 7 days · {studyStreak(data.sessions, today)} day streak
        </p>
        <div className="mt-4 flex h-32 items-end gap-1">
          {days.map((d, i) => (
            <div key={d} className="flex flex-1 flex-col items-center gap-1" title={`${d}: ${hm(perDay[i]!)}`}>
              <div className="w-full rounded-t bg-accent" style={{ height: `${(perDay[i]! / max) * 100}px` }} />
              <span className={`text-[10px] ${d === today ? 'font-bold' : 'text-muted'}`}>{parse(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">By subject</h2>
        {all.size === 0 ? (
          <p className="mt-2 text-muted">Focus sessions show up here.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-1 font-medium" />
                <th className="py-1 text-right font-medium">This week</th>
                <th className="py-1 text-right font-medium">All time</th>
              </tr>
            </thead>
            <tbody>
              {[...all.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([id, min]) => (
                  <tr key={id ?? 'free'} className="border-t border-line">
                    <td className="py-2">{id ? (exam(id)?.subject ?? 'Deleted exam') : 'Free study'}</td>
                    <td className="py-2 text-right">{hm(week.get(id) ?? 0)}</td>
                    <td className="py-2 text-right">{hm(min)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function example(today: string): Exam[] {
  const t = (names: [string, Confidence][]) => names.map(([name, confidence]) => ({ id: crypto.randomUUID(), name, confidence }));
  return [
    { id: crypto.randomUUID(), subject: 'Programming', date: addDays(today, 6), colour: 0, topics: t([['Loops and arrays', 2], ['Classes and objects', 1], ['Recursion', 1], ['Exceptions', 3]]) },
    { id: crypto.randomUUID(), subject: 'Statistics', date: addDays(today, 11), colour: 1, topics: t([['Probability', 2], ['Hypothesis tests', 1], ['Regression', 2]]) },
    { id: crypto.randomUUID(), subject: 'Physics', date: addDays(today, 17), colour: 2, topics: t([['Mechanics', 3], ['Electricity', 1], ['Waves', 2]]) },
  ];
}

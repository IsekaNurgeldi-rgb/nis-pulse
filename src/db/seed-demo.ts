import { hashPassword } from "better-auth/crypto";
import type { Pool, PoolClient } from "pg";
import { academicYearStart } from "../lib/academic-year";
import { addDays, localDate, startOfWeek, weekdayOf } from "../lib/dates";

/**
 * Demo student for showing the product: a filled account (schedule, СОР/СОЧ,
 * grades, homework, diary, Focus Garden) that anyone with the shared login can open.
 *
 * Safety: the demo lives in its own class (letter "ДМ") so its schedule and
 * homework never reach real students, and only rows of the demo user and that
 * class are ever deleted. Data is rebuilt relative to "today" on every deploy,
 * so the schedule and deadlines always look current.
 */
export const DEMO_EMAIL = "demo@nispulse.kz";
export const DEMO_PASSWORD = "DemoPulse2026";
export const DEMO_CLASS_LETTER = "ДМ";
const TZ = "Asia/Almaty";

/** Lesson grid: [period, start, end]. */
const PERIODS: [number, string, string][] = [
  [1, "08:00", "08:40"],
  [2, "08:50", "09:30"],
  [3, "09:45", "10:25"],
  [4, "10:40", "11:20"],
  [5, "11:30", "12:10"],
  [6, "12:30", "13:10"],
  [7, "13:20", "14:00"],
];

/** Weekly timetable by weekday (1 = Monday), subject codes in period order. */
const TIMETABLE: Record<number, string[]> = {
  1: ["algebra", "physics", "english", "kazakh_language", "chemistry", "informatics"],
  2: ["geometry", "russian_literature", "physics", "biology", "kazakhstan_history", "english", "algebra"],
  3: ["algebra", "kazakh_literature", "chemistry", "english", "world_history", "informatics"],
  4: ["physics", "geometry", "russian_language", "biology", "english", "global_perspectives", "algebra"],
  5: ["chemistry", "algebra", "kazakh_language", "geography", "physics", "english"],
};

export function currentQuarterOf(day: string): 1 | 2 | 3 | 4 {
  const m = Number(day.slice(5, 7));
  if (m >= 9 && m <= 10) return 1;
  if (m >= 11) return 2;
  if (m <= 3) return 3;
  return 4;
}

/** Next school day (Mon–Fri) on or after `day` that has `code` in the timetable. */
export function nextLessonDay(day: string, code: string): string {
  for (let i = 0; i < 14; i++) {
    const d = addDays(day, i);
    if (TIMETABLE[weekdayOf(d)]?.includes(code)) return d;
  }
  return day;
}

type Grade = { code: string; quarter: number; kind: "sor" | "soch"; score: number; max: number; title: string; daysAgo: number };

/** Quarter dates are approximate; only the order matters for the charts. */
function gradeRows(quarter: number): Grade[] {
  const past: Grade[] = [];
  const q1: [string, number[], number][] = [
    ["algebra", [8, 9, 7], 23],
    ["geometry", [9, 10], 27],
    ["physics", [10, 9, 9], 26],
    ["chemistry", [7, 8], 21],
    ["biology", [9, 10], 28],
    ["english", [14, 13, 15], 27],
    ["kazakh_language", [8, 9], 24],
    ["informatics", [10, 10], 29],
    ["kazakhstan_history", [12, 14], 25],
    ["russian_literature", [9, 8], 22],
  ];
  // Earlier quarters this year are complete: СОРы (max 10/15) plus СОЧ (max 30).
  for (let q = 1; q < quarter; q++) {
    for (const [code, sors, soch] of q1) {
      const max = code === "english" || code === "kazakhstan_history" ? 15 : 10;
      sors.forEach((s, i) => past.push({ code, quarter: q, kind: "sor", score: Math.max(0, s - (q - 1)), max, title: `СОР ${i + 1}`, daysAgo: 60 * (quarter - q) + 30 - i * 10 }));
      past.push({ code, quarter: q, kind: "soch", score: soch, max: 30, title: "СОЧ", daysAgo: 60 * (quarter - q) + 5 });
    }
  }
  // Current quarter: some СОРы done; a fresh low algebra score drives the "prepare" hint.
  past.push(
    { code: "algebra", quarter, kind: "sor", score: 8, max: 10, title: "СОР 1", daysAgo: 30 },
    { code: "algebra", quarter, kind: "sor", score: 4, max: 10, title: "СОР 2", daysAgo: 2 },
    { code: "physics", quarter, kind: "sor", score: 9, max: 10, title: "СОР 1", daysAgo: 25 },
    { code: "physics", quarter, kind: "sor", score: 8, max: 10, title: "СОР 2", daysAgo: 9 },
    { code: "chemistry", quarter, kind: "sor", score: 6, max: 10, title: "СОР 1", daysAgo: 20 },
    { code: "english", quarter, kind: "sor", score: 14, max: 15, title: "СОР 1", daysAgo: 18 },
    { code: "english", quarter, kind: "sor", score: 13, max: 15, title: "СОР 2", daysAgo: 6 },
    { code: "biology", quarter, kind: "sor", score: 10, max: 10, title: "СОР 1", daysAgo: 16 },
    { code: "geometry", quarter, kind: "sor", score: 7, max: 10, title: "СОР 1", daysAgo: 12 },
    { code: "kazakh_language", quarter, kind: "sor", score: 9, max: 10, title: "СОР 1", daysAgo: 14 },
    { code: "informatics", quarter, kind: "sor", score: 10, max: 10, title: "СОР 1", daysAgo: 11 },
  );
  return past;
}

async function ensureDemoUser(c: PoolClient): Promise<string> {
  const hash = await hashPassword(DEMO_PASSWORD);
  const existing = await c.query<{ id: string }>("select id from users where lower(email) = $1", [DEMO_EMAIL]);
  let userId = existing.rows[0]?.id;
  if (!userId) {
    userId = (await c.query<{ id: string }>("insert into users (id, name, email, email_verified) values (gen_random_uuid(), 'Айдана', $1, true) returning id", [DEMO_EMAIL])).rows[0].id;
  }
  // The password is public, so reset it on every deploy in case a visitor changed it.
  const acc = await c.query("update accounts set password = $2, updated_at = now() where user_id = $1 and provider_id = 'credential'", [userId, hash]);
  if (!acc.rowCount) {
    await c.query("insert into accounts (id, user_id, account_id, provider_id, password) values (gen_random_uuid(), $1, $3, 'credential', $2)", [userId, hash, userId]);
  }
  return userId;
}

export async function seedDemoAccount(pool: Pool, now = new Date()) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const userId = await ensureDemoUser(c);
    const today = localDate(now, TZ);
    const year = academicYearStart(now, TZ);
    const quarter = currentQuarterOf(today);

    const school = await c.query<{ id: string; city_id: string }>("select id, city_id from schools where slug = 'astana-phm'");
    if (!school.rows[0]) throw new Error("seed-demo: school astana-phm missing");
    const { id: schoolId, city_id: cityId } = school.rows[0];
    const cls = await c.query<{ id: string }>(
      `insert into classes (id, school_id, grade, letter, academic_year, status) values (gen_random_uuid(), $1, 10, $2, $3, 'verified')
       on conflict (school_id, grade, letter, academic_year) do update set updated_at = now() returning id`,
      [schoolId, DEMO_CLASS_LETTER, year],
    );
    const classId = cls.rows[0].id;
    const subj = new Map((await c.query<{ id: string; code: string }>("select id, code from subjects")).rows.map((r) => [r.code, r.id]));
    const sid = (code: string) => {
      const v = subj.get(code);
      if (!v) throw new Error(`seed-demo: subject ${code} missing`);
      return v;
    };

    // Wipe only demo-owned rows, then rebuild.
    for (const t of ["grade_entries", "grade_targets", "personal_tasks", "homework_status", "reminders", "diary_entries", "focus_sessions", "plants", "practice_attempts"]) {
      await c.query(`delete from ${t} where user_id = $1`, [userId]);
    }
    for (const t of ["homework", "assessments", "lessons"]) await c.query(`delete from ${t} where class_id = $1`, [classId]);

    await c.query(
      `insert into user_profiles (user_id, city_id, school_id, class_id, goals, onboarded_at) values ($1, $2, $3, $4, $5, now())
       on conflict (user_id) do update set city_id = excluded.city_id, school_id = excluded.school_id, class_id = excluded.class_id, goals = excluded.goals, onboarded_at = coalesce(user_profiles.onboarded_at, now())`,
      [userId, cityId, schoolId, classId, ["Закончить четверть без четвёрок по алгебре", "Сдать СОЧ по физике на 5", "IELTS 7.0 к лету"]],
    );
    await c.query("insert into user_settings (user_id) values ($1) on conflict (user_id) do nothing", [userId]);
    const hasConsent = await c.query("select 1 from consents where user_id = $1 and revoked_at is null limit 1", [userId]);
    if (!hasConsent.rowCount) {
      await c.query("insert into consents (id, user_id, kind, version) select gen_random_uuid(), $1, k::consent_kind, '2026-12-12' from unnest(array['terms','privacy','ai_processing']) k", [userId]);
    }

    for (const [wd, codes] of Object.entries(TIMETABLE)) {
      for (const [i, code] of codes.entries()) {
        const [period, start, end] = PERIODS[i];
        await c.query("insert into lessons (id, class_id, subject_id, weekday, period, starts_at, ends_at, room) values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7)", [classId, sid(code), Number(wd), period, start, end, `${200 + ((i * 7 + Number(wd) * 3) % 30)}`]);
      }
    }

    // Upcoming СОР/СОЧ on days that have the subject; algebra СОР is on the next algebra day.
    const tomorrow = addDays(today, 1);
    const upcoming: [string, "sor" | "soch", string, string][] = [
      ["algebra", "sor", "СОР 3: Квадратичная функция", nextLessonDay(tomorrow, "algebra")],
      ["chemistry", "sor", "СОР 2: Скорость реакции", nextLessonDay(addDays(today, 3), "chemistry")],
      ["physics", "soch", "СОЧ за четверть", nextLessonDay(addDays(today, 7), "physics")],
      ["english", "soch", "СОЧ: Reading & Writing", nextLessonDay(addDays(today, 9), "english")],
      ["algebra", "soch", "СОЧ за четверть", nextLessonDay(addDays(today, 10), "algebra")],
    ];
    for (const [code, kind, title, date] of upcoming) {
      const time = PERIODS[Math.max(0, TIMETABLE[weekdayOf(date)].indexOf(code))][1];
      await c.query("insert into assessments (id, class_id, subject_id, kind, title, date, starts_at, quarter) values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7)", [classId, sid(code), kind, title, date, time, quarter]);
    }

    const hw: [string, string, string | null, number, boolean][] = [
      ["algebra", "№ 214–220, построить графики", "Учебник, параграф 12", 1, false],
      ["physics", "Лабораторная: маятник, оформить отчёт", null, 2, false],
      ["english", "Essay: Technology in education (250 words)", "Use at least 5 linking words", 4, false],
      ["chemistry", "Конспект параграфа 9 + задачи 1–5", null, 3, false],
      ["kazakh_language", "Мәтінді оқу, 5 сұраққа жауап", null, -1, true],
    ];
    for (const [code, title, desc, due, done] of hw) {
      const id = (await c.query<{ id: string }>("insert into homework (id, class_id, subject_id, title, description, due_date) values (gen_random_uuid(), $1, $2, $3, $4, $5) returning id", [classId, sid(code), title, desc, addDays(today, due)])).rows[0].id;
      if (done) await c.query("insert into homework_status (homework_id, user_id) values ($1, $2)", [id, userId]);
    }
    await c.query(
      `insert into personal_tasks (id, user_id, subject_id, title, description, due_date, done_at) values
       (gen_random_uuid(), $1, $2, 'Разобрать ошибки СОР 2 по алгебре', 'Дискриминант и вершина параболы', $4, null),
       (gen_random_uuid(), $1, $3, 'Повторить формулы кинематики к СОЧ', null, $5, null),
       (gen_random_uuid(), $1, null, 'Записаться на пробный IELTS', null, $6, now())`,
      [userId, sid("algebra"), sid("physics"), tomorrow, addDays(today, 5), addDays(today, -2)],
    );

    for (const g of gradeRows(quarter)) {
      await c.query("insert into grade_entries (id, user_id, subject_id, academic_year, quarter, kind, score, max_score, title, date) values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9)", [userId, sid(g.code), year, g.quarter, g.kind, g.score, g.max, g.title, addDays(today, -g.daysAgo)]);
    }
    for (const [code, target] of [["algebra", 5], ["physics", 5], ["english", 5], ["chemistry", 4]] as const) {
      await c.query("insert into grade_targets (id, user_id, subject_id, academic_year, target) values (gen_random_uuid(), $1, $2, $3, $4)", [userId, sid(code), year, target]);
    }

    const week = startOfWeek(today);
    await c.query(
      `insert into diary_entries (id, user_id, kind, title, body, category, date, start_time, end_time, recurrence, done_at, ai_visible) values
       (gen_random_uuid(), $1, 'event', 'Тренировка по волейболу', null, 'Спорт', $2, '16:00', '17:30', 'weekly', null, true),
       (gen_random_uuid(), $1, 'event', 'Олимпиадный кружок по физике', 'Кабинет 214', 'Учёба', $3, '15:00', '16:30', 'none', null, true),
       (gen_random_uuid(), $1, 'todo', 'Купить тетрадь для лабораторных', null, 'Личное', $4, null, null, 'none', null, false),
       (gen_random_uuid(), $1, 'todo', 'Позвонить бабушке', null, 'Личное', $5, null, null, 'none', now(), false),
       (gen_random_uuid(), $1, 'note', 'Идеи для проекта по Global Perspectives', 'Тема: доступ к чистой воде в регионах Казахстана. Найти 3 источника.', 'Учёба', null, null, null, 'none', null, true)`,
      [userId, addDays(week, 1), addDays(today, 2), today, addDays(today, -1)],
    );
    const remindAt = new Date(`${addDays(today, 1)}T19:00:00+05:00`);
    await c.query("insert into reminders (id, user_id, title, description, remind_at, recurrence, sound) values (gen_random_uuid(), $1, 'Повторить алгебру перед СОР', 'Квадратичная функция, 20 минут', $2, 'none', true)", [userId, remindAt]);

    // Focus Garden: three grown trees in the garden, one growing, a week of sessions.
    const day = (n: number, h: number) => new Date(`${addDays(today, -n)}T${String(h).padStart(2, "0")}:00:00+05:00`);
    const full = 5 * 3600;
    for (const [species, n, code] of [["oak", 20, "physics"], ["sakura", 13, "english"], ["spruce", 7, "algebra"]] as const) {
      await c.query("insert into plants (id, user_id, species, subject_id, growth_seconds, planted_at, gardened_at) values (gen_random_uuid(), $1, $2, $3, $4, $5, $6)", [userId, species, sid(code), full, day(n, 15), day(n - 4, 20)]);
    }
    const growing = (await c.query<{ id: string }>("insert into plants (id, user_id, species, subject_id, growth_seconds, planted_at) values (gen_random_uuid(), $1, 'sakura', $2, $3, $4) returning id", [userId, sid("algebra"), Math.round(full * 0.55), day(3, 16)])).rows[0].id;
    const sessions: [number, number, string, string, number][] = [
      [6, 17, "physics", "Задачи на импульс", 50],
      [5, 18, "english", "Reading practice", 25],
      [4, 16, "algebra", "Квадратные уравнения", 45],
      [3, 17, "algebra", "Графики функций", 50],
      [2, 19, "chemistry", "Скорость реакции", 25],
      [1, 18, "algebra", "Разбор СОР 2", 40],
      [0, 8, "english", "Essay outline", 25],
    ];
    for (const [n, h, code, topic, min] of sessions) {
      const start = day(n, h);
      await c.query(
        "insert into focus_sessions (id, user_id, plant_id, subject_id, topic, method, planned_seconds, started_at, ended_at, focused_seconds, status) values (gen_random_uuid(), $1, $2, $3, $4, 'pomodoro', $5, $6, $7, $5, 'completed')",
        [userId, n <= 3 ? growing : null, sid(code), topic, min * 60, start, new Date(start.getTime() + min * 60_000)],
      );
    }
    await c.query("commit");
    return { userId, classId };
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

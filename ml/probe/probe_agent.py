#!/usr/bin/env python3
"""Asks the local model (mlx_lm.server on 127.0.0.1:8080) the questions students ask Pulse AI,
with the site's exact system prompt and tools (agent-fixture.json, made by dump.ts) and fake
tool results, the same way the site does (3 steps, last one without tools).
Run on the Mac while ml/serve_site.sh is running:  python3 ml/probe/probe_agent.py > ml/probe/out.txt
Nothing leaves the Mac; no real student data is used."""
import json, re, sys, time, urllib.request, datetime, os

HERE = os.path.dirname(os.path.abspath(__file__))
URL = os.environ.get("PROBE_URL", "http://127.0.0.1:8080/v1/chat/completions")
FIX = json.load(open(os.path.join(HERE, "agent-fixture.json")))
TODAY = datetime.date.today()
D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()

FAKE = {
    "get_schedule": {"weekly_lessons": [
        {"weekday": w, "period": p, "start": s, "end": e, "subject": subj, "room": "2.14"}
        for w in range(1, 6) for p, s, e, subj in [(1, "08:00", "08:40", "Математика"), (2, "08:50", "09:30", "Физика"), (3, "09:40", "10:20", "Казахский язык"), (4, "10:40", "11:20", "История Казахстана")]],
        "assessments": [{"kind": "СОР", "date": D(2), "start": "10:40", "subject": "Физика", "title": "СОР 3", "quarter": 2},
                        {"kind": "СОЧ", "date": D(9), "start": None, "subject": "Математика", "title": None, "quarter": 2}],
        "schedule_connected": True},
    "get_grades": [{"subject": "Физика", "target": 5, "year_grade": None, "quarters": {"2": {"percent": 65, "grade": 4, "entries": ["СОР 14/20", "СОР 12/20"], "soch_needed": {"for_5": "A 5 for the quarter is impossible even with a perfect СОЧ (best possible: 4).", "for_4": "A 4 for the quarter needs at least 64% on the СОЧ."}}}},
                   {"subject": "Математика", "target": 5, "year_grade": None, "quarters": {"2": {"percent": 90, "grade": 5, "entries": ["СОР 18/20"], "soch_needed": {"for_5": "A 5 for the quarter needs at least 80% on the СОЧ.", "for_4": "A 4 for the quarter needs at least 40% on the СОЧ."}}}}],
    "get_tasks": [{"id": "11111111-1111-4111-8111-111111111111", "kind": "class", "title": "Упражнения 5-9", "subject": "Алгебра", "due": D(1)},
                  {"id": "22222222-2222-4222-8222-222222222222", "kind": "personal", "title": "Эссе по истории", "subject": None, "due": D(3)}],
    "list_diary": {"entries": [{"date": D(1), "time": "16:00", "kind": "event", "title": "Кружок робототехники", "done": False}], "hidden_private_entries": 1},
    "list_reminders": [{"id": "33333333-3333-4333-8333-333333333333", "title": "Повторить формулы", "local_time": f"{D(1)} 19:00", "recurrence": "none"}],
    "get_study_progress": {"today_plan": [], "topics": [{"subject": "Физика", "topic": "Законы Ньютона", "level": "needs_review", "practice": "2/5", "self_rating": None, "next_review": D(1)}]},
}
WRITE = {"create_task": {"created": True}, "complete_task": {"updated": True}, "remember": {"saved": True}, "forget": {"deleted": True},
         "create_diary_entry": {"created": True}, "create_reminder": {"created": True, "id": "r9"}, "move_reminder": {"moved": True}, "update_task": {"updated": True}, "add_assessment": {"added": True, "subject": "Химия"},
         "set_lesson": {"saved": True, "subject": "Физика"}, "remove_lesson": {"removed": True}}

ANNOUNCE = re.compile(r"((сейчас|сначала|давай(те)?)\s+(я\s+)?(посмотрю|проверю|уточню|гляну|узнаю)|посмотрю,?\s+(что|какие|как|есть)|let me (check|look|see)|i'?ll (check|look)|қарап шығайын|тексеріп көрейін)", re.I)

QUESTIONS = [
    ("chat", "привет, что ты умеешь?"),
    ("chat", "что у меня завтра?"),
    ("chat", "когда ближайший сор?"),
    ("chat", "как у меня с физикой?"),
    ("chat", "сколько мне нужно на соч по физике, чтобы была 5?"),
    ("chat", "добавь задачу подготовить презентацию по биологии на пятницу"),
    ("chat", "я сделал упражнения по алгебре"),
    ("chat", "напомни мне завтра в 7 вечера повторить формулы"),
    ("chat", "перенеси напоминание про формулы на 20:30"),
    ("chat", "запиши в дневник: в субботу олимпиада в 10:00"),
    ("chat", "у меня в среду 5 уроком теперь химия с 11:30 до 12:10"),
    ("chat", "убери 4 урок в пятницу"),
    ("chat", "добавь сор по химии 22 декабря"),
    ("chat", "дай совет как не уставать к концу недели"),
    ("chat", "объясни законы ньютона"),
    ("focus", "не могу сосредоточиться на домашке"),
    ("plan", "составь план на завтра"),
    ("check", "проверь меня по физике"),
    ("chat", "запомни что я хочу поступить в NU"),
]

def call(messages, tools):
    body = {"model": os.environ.get("AI_MODEL", "default_model"), "messages": messages, "temperature": 0.3, "max_tokens": 300,
            "repetition_penalty": 1.15, "chat_template_kwargs": {"enable_thinking": False}}
    if tools: body["tools"] = tools
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)["choices"][0]["message"]

WD = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

def when(d):
    dd = datetime.date.fromisoformat(d); n = (dd - TODAY).days
    rel = "today" if n == 0 else "tomorrow" if n == 1 else f"in {n} days" if n > 0 else f"{-n} days ago"
    return f"{d} ({WD[dd.isoweekday() - 1]}, {rel})"

def snapshot():
    """Same shape as studentSnapshot() in src/server/ai/agent.ts."""
    les = FAKE["get_schedule"]["weekly_lessons"]
    out = ["Student data now (use it; call tools for other dates or details):"]
    for label, n in (("Today", 0), ("Tomorrow", 1)):
        d = TODAY + datetime.timedelta(days=n)
        ls = [l for l in les if l["weekday"] == d.isoweekday()]
        out.append(f"{label} {d.isoformat()} lessons: " + ("; ".join(f"{l['period']}. {l['start']}-{l['end']} {l['subject']}" for l in ls) or "none"))
    out.append("СОР/СОЧ next 2 weeks: " + "; ".join(f"{a['kind']} {a['subject']} {when(a['date'])}" + (f" at {a['start']}" if a['start'] else "") for a in FAKE["get_schedule"]["assessments"]))
    out.append("Open tasks (id, kind): " + "; ".join(f"\"{t['title']}\"" + (f" [{t['subject']}]" if t['subject'] else "") + (f" due {when(t['due'])}" if t['due'] else "") + f" (id {t['id']}, {t['kind']})" for t in FAKE["get_tasks"]))
    g = []
    for s_ in FAKE["get_grades"]:
        q, v = sorted(s_["quarters"].items())[-1]
        need = f". {v['soch_needed']['for_5']} {v['soch_needed']['for_4']}" if v.get("soch_needed") else ""
        g.append(f"- {s_['subject']}: quarter {q} now {v['percent']}% = grade {v['grade']}, goal {s_['target']}{need}")
    out.append("Grades:\n" + "\n".join(g))
    out.append("Topics to review: " + "; ".join(f"{t['subject']}: {t['topic']}" for t in FAKE["get_study_progress"]["topics"]))
    out.append("Active reminders: " + "; ".join(f"\"{r['title']}\" {when(r['local_time'][:10])} at {r['local_time'][11:]} (id {r['id']})" for r in FAKE["list_reminders"]))
    return "\n".join(out)

EXPLAIN = re.compile(r"(объясни|обьясни|растолкуй|что такое|что значит|расскажи (про|о)|кратко скажи|түсіндір|деген не|explain|what is|what are|tell me about)", re.I)
GRADE_NEED = re.compile(r"(соч|тжб|четверт|тоқсан|quarter|итог)", re.I)
GRADE_NEED2 = re.compile(r"(нужн|надо|скок|скольк|реально|можно|получ|выйд|выйт|қанша|керек|бола ма|need|can i|possible|get a)", re.I)
REMEMBER_WORDS = re.compile(r"(запомн|помни|забудь|забыть|remember|forget|сақта|ұмыт)", re.I)
BULK = re.compile(r"(все|всё|всех|барлық|all)\s+(мои\s+)?(задач|задан|урок|напомин|запис|тапсырма|task|lesson|reminder)", re.I)
LANG = {"ru": "Russian", "kk": "Kazakh", "en": "English"}

def hints(q, locale):
    """Mirror of turnHints() in src/server/ai/agent.ts."""
    h = []
    if locale != "ru": h.append(f"Reply in {LANG.get(locale, 'Russian')} (keep subject and task names as they are).")
    if BULK.search(q): h.append("This would change many items: list them and ask the student to confirm before calling any tool.")
    if EXPLAIN.search(q): h.append("The student asks to explain a topic. Do NOT explain it, give no definitions or formulas. In one line say Pulse helps with planning, focus and self-checks, then offer a short knowledge check on that topic.")
    if GRADE_NEED.search(q) and GRADE_NEED2.search(q):
        facts = []
        for s_ in FAKE["get_grades"]:
            qq, v = sorted(s_["quarters"].items())[-1]
            need = f" {v['soch_needed']['for_5']} {v['soch_needed']['for_4']}" if v.get("soch_needed") else ""
            facts.append((s_["subject"], f"{s_['subject']}: now {v['percent']}% = grade {v['grade']}.{need}"))
        named = [f for sub, f in facts if sub.lower()[:4] in q.lower().replace("ё", "е")]
        h.append("Exact grade facts (computed by the site with the official NIS formula; repeat them, never calculate or change numbers): " + " ".join(named or [f for _, f in facts]))
    return h

def run(mode, q, locale="ru", history=None):
    days = []
    for i in range(8):
        d = TODAY + datetime.timedelta(days=i)
        days.append(f"{'today' if i == 0 else 'tomorrow' if i == 1 else 'then'} {d.isoformat()} = {WD[d.isoweekday() - 1]} (weekday {d.isoweekday()})")
    ctx = f"Dates: {'; '.join(days)}.\nTime zone Asia/Almaty.\nRemembered facts (id: fact):\n- none yet\n\n{snapshot()}"
    prompt = FIX.get("by_locale", {}).get(locale, FIX["prompts"])[mode]
    msgs = [{"role": "system", "content": prompt + "\n\n" + ctx}, *(history or []), {"role": "user", "content": q + (f"\n\n[Pulse note for this reply: {' '.join(hints(q, locale))}]" if hints(q, locale) else "")}]
    tools = FIX["tools"] if REMEMBER_WORDS.search(q) else [t for t in FIX["tools"] if t["function"]["name"] not in ("remember", "forget")]
    t0, calls = time.time(), []
    for step in range(3):
        m = call(msgs, None if step == 2 else tools)
        tcs = m.get("tool_calls") or []
        text = (m.get("content") or "").strip()
        if not tcs and step < 2 and ANNOUNCE.search(text) and len(text) <= 220 and "?" not in text:
            calls.append("(retry after announcement)")
            msgs += [{"role": "assistant", "content": text}, {"role": "user", "content": "Do not announce it. Use the student data above or call the tool now, then give the actual answer."}]
            continue
        if not tcs:
            return text, calls, time.time() - t0
        msgs.append({"role": "assistant", "content": m.get("content"), "tool_calls": tcs})
        for i, c in enumerate(tcs):
            name, args = c["function"]["name"], c["function"].get("arguments") or "{}"
            calls.append(f"{name}({args})")
            res = FAKE.get(name) or WRITE.get(name) or {"error": "unknown tool"}
            msgs.append({"role": "tool", "tool_call_id": c.get("id") or f"c{step}{i}", "content": json.dumps(res, ensure_ascii=False)})
    return "(no text after 3 steps)", calls, time.time() - t0

QFILE = os.environ.get("PROBE_QUESTIONS")
if QFILE:
    # One JSON line per case: {"id", "locale", "mode", "turns": [{"q", "tools", "time", "a"}], "expect"}.
    # Sequential, one request at a time, so the Mac is never overloaded.
    for case in json.load(open(QFILE)):
        history, turns = [], []
        for q in case["turns"]:
            try:
                text, calls, dt = run(case["mode"], q, case["locale"], history)
            except Exception as e:
                text, calls, dt = f"ERROR {e}", [], 0
            turns.append({"q": q, "tools": calls, "time": round(dt, 1), "a": text})
            history += [{"role": "user", "content": q}, {"role": "assistant", "content": text}]
        print(json.dumps({"id": case["id"], "locale": case["locale"], "mode": case["mode"], "expect": case["expect"], "turns": turns}, ensure_ascii=False), flush=True)
    sys.exit(0)

only = sys.argv[1:]
for i, (mode, q) in enumerate(QUESTIONS):
    if only and str(i) not in only: continue
    try:
        text, calls, dt = run(mode, q)
    except Exception as e:
        text, calls, dt = f"ERROR {e}", [], 0
    print(f"=== {i} [{mode}] {q}\n  tools: {'; '.join(calls) or '-'}\n  time: {dt:.1f}s\n{text}\n", flush=True)

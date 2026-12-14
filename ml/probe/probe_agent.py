#!/usr/bin/env python3
"""Asks the local model (mlx_lm.server on 127.0.0.1:8080) the questions students ask Pulse AI,
with the site's exact system prompt and tools (agent-fixture.json, made by dump.ts) and fake
tool results, the same way the site does (3 steps, last one without tools).
Run on the Mac while ml/serve_site.sh is running:  python3 ml/probe/probe_agent.py > ml/probe/out.txt
Nothing leaves the Mac; no real student data is used."""
import json, sys, time, urllib.request, datetime, os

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
    "get_grades": [{"subject": "Физика", "target": 5, "year_grade": None, "quarters": {"2": {"percent": 71, "grade": 4, "entries": ["СОР1 14/20", "СОР2 12/20"]}}},
                   {"subject": "Математика", "target": 5, "year_grade": None, "quarters": {"2": {"percent": 88, "grade": 5, "entries": ["СОР1 18/20"]}}}],
    "get_tasks": [{"id": "11111111-1111-4111-8111-111111111111", "kind": "class", "title": "Упражнения 5-9", "subject": "Алгебра", "due": D(1)},
                  {"id": "22222222-2222-4222-8222-222222222222", "kind": "personal", "title": "Эссе по истории", "subject": None, "due": D(3)}],
    "list_diary": {"entries": [{"date": D(1), "time": "16:00", "kind": "event", "title": "Кружок робототехники", "done": False}], "hidden_private_entries": 1},
    "list_reminders": [{"id": "33333333-3333-4333-8333-333333333333", "title": "Повторить формулы", "local_time": f"{D(1)} 19:00", "recurrence": "none"}],
    "get_study_progress": {"today_plan": [], "topics": [{"subject": "Физика", "topic": "Законы Ньютона", "level": "needs_review", "practice": "2/5", "self_rating": None, "next_review": D(1)}]},
}
WRITE = {"create_task": {"created": True}, "complete_task": {"updated": True}, "remember": {"saved": True}, "forget": {"deleted": True},
         "create_diary_entry": {"created": True}, "set_reminder": {"created": True}, "add_assessment": {"added": True, "subject": "Химия"},
         "set_lesson": {"saved": True, "subject": "Физика"}, "remove_lesson": {"removed": True}}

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

def run(mode, q):
    ctx = f"Today is {TODAY.isoformat()} (weekday {TODAY.isoweekday()}, 1 = Monday), time zone Asia/Almaty.\nRemembered facts (id: fact):\n- none yet"
    msgs = [{"role": "system", "content": FIX["prompts"][mode] + "\n\n" + ctx}, {"role": "user", "content": q}]
    t0, calls = time.time(), []
    for step in range(3):
        m = call(msgs, None if step == 2 else FIX["tools"])
        tcs = m.get("tool_calls") or []
        if not tcs:
            return (m.get("content") or "").strip(), calls, time.time() - t0
        msgs.append({"role": "assistant", "content": m.get("content"), "tool_calls": tcs})
        for i, c in enumerate(tcs):
            name, args = c["function"]["name"], c["function"].get("arguments") or "{}"
            calls.append(f"{name}({args})")
            res = FAKE.get(name) or WRITE.get(name) or {"error": "unknown tool"}
            msgs.append({"role": "tool", "tool_call_id": c.get("id") or f"c{step}{i}", "content": json.dumps(res, ensure_ascii=False)})
    return "(no text after 3 steps)", calls, time.time() - t0

only = sys.argv[1:]
for i, (mode, q) in enumerate(QUESTIONS):
    if only and str(i) not in only: continue
    try:
        text, calls, dt = run(mode, q)
    except Exception as e:
        text, calls, dt = f"ERROR {e}", [], 0
    print(f"=== {i} [{mode}] {q}\n  tools: {'; '.join(calls) or '-'}\n  time: {dt:.1f}s\n{text}\n", flush=True)

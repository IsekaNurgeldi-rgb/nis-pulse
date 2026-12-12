"""
Builds the synthetic training set for the NIS Pulse agent model.

Every example is generated from templates with made-up content: no real student,
grade, diary entry or chat is used. Do not add real data here without the
student's (and, under 18, a parent's) written consent.

The system prompt and tool schemas come from src/server/ai/agent-contract.json,
the same file the platform uses, so model and platform always agree.

    python pulse_data.py              # writes data/train.jsonl, valid.jsonl, test.jsonl
    python pulse_data.py --seed 7 --train 2000

Templates are split: the last phrasing of each intent is held out for the test set,
so the eval measures generalisation to new wording, not memorisation.
"""

from __future__ import annotations

import argparse
import json
import math
import random
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTRACT_PATH = ROOT.parent / "src" / "server" / "ai" / "agent-contract.json"
CONTRACT = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
TOOLS = [{"type": "function", "function": t} for t in CONTRACT["tools"]]
TOOL_NAMES = {t["name"] for t in CONTRACT["tools"]}
TZ = "Asia/Almaty"
LANGS = ("ru", "kk", "en")
WEEKDAYS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def system_prompt(now: datetime) -> str:
    return (
        CONTRACT["systemPrompt"]
        .replace("{date}", now.strftime("%Y-%m-%d"))
        .replace("{weekday}", WEEKDAYS_EN[now.weekday()])
        .replace("{time}", now.strftime("%H:%M"))
        .replace("{timezone}", TZ)
    )


# --------------------------------------------------------------------------- vocab

# (ru nominative, ru "по ..." form, kk nominative, en)
SUBJECTS = [
    ("математика", "по математике", "математика", "math"),
    ("алгебра", "по алгебре", "алгебра", "algebra"),
    ("геометрия", "по геометрии", "геометрия", "geometry"),
    ("физика", "по физике", "физика", "physics"),
    ("химия", "по химии", "химия", "chemistry"),
    ("биология", "по биологии", "биология", "biology"),
    ("история Казахстана", "по истории Казахстана", "Қазақстан тарихы", "history of Kazakhstan"),
    ("английский язык", "по английскому", "ағылшын тілі", "English"),
    ("казахский язык", "по казахскому", "қазақ тілі", "Kazakh"),
    ("информатика", "по информатике", "информатика", "computer science"),
    ("география", "по географии", "география", "geography"),
]

# subject index -> topics (ru, kk, en)
TOPICS = {
    0: [("проценты", "пайыздар", "percentages"), ("дроби", "бөлшектер", "fractions")],
    1: [("квадратные уравнения", "квадрат теңдеулер", "quadratic equations"), ("логарифмы", "логарифмдер", "logarithms"), ("производная", "туынды", "derivatives")],
    2: [("окружность", "шеңбер", "circles"), ("теорема Пифагора", "Пифагор теоремасы", "the Pythagorean theorem"), ("подобие треугольников", "үшбұрыштардың ұқсастығы", "similar triangles")],
    3: [("законы Ньютона", "Ньютон заңдары", "Newton's laws"), ("закон Ома", "Ом заңы", "Ohm's law"), ("кинематика", "кинематика", "kinematics")],
    4: [("молярная масса", "молярлық масса", "molar mass"), ("окислительно-восстановительные реакции", "тотығу-тотықсыздану реакциялары", "redox reactions"), ("периодическая система", "периодтық жүйе", "the periodic table")],
    5: [("фотосинтез", "фотосинтез", "photosynthesis"), ("строение клетки", "жасуша құрылысы", "cell structure"), ("генетика", "генетика", "genetics")],
    6: [("Казахское ханство", "Қазақ хандығы", "the Kazakh Khanate"), ("Алаш Орда", "Алаш Орда", "Alash Orda")],
    7: [("Present Perfect", "Present Perfect", "the present perfect"), ("эссе-аргументация", "аргументтік эссе", "argumentative essays")],
    8: [("септіктер", "септіктер", "Kazakh noun cases")],
    9: [("алгоритмы сортировки", "сұрыптау алгоритмдері", "sorting algorithms"), ("циклы в Python", "Python-дағы циклдер", "loops in Python")],
    10: [("климатические пояса", "климаттық белдеулер", "climate zones"), ("литосфера", "литосфера", "the lithosphere")],
}

# activity templates producing a reminder/diary/task title. {ru}/{po}/{kk}/{en} = subject forms.
ACTIVITIES = [
    ("подготовиться к СОРу {po}", "{kk} пәнінен БЖБ-ға дайындалу", "prepare for the {en} SOR"),
    ("подготовиться к СОЧ {po}", "{kk} пәнінен ТЖБ-ға дайындалу", "prepare for the {en} SOCH"),
    ("сделать домашку {po}", "{kk} пәнінен үй тапсырмасын орындау", "do my {en} homework"),
    ("повторить конспект {po}", "{kk} конспектісін қайталау", "review my {en} notes"),
    ("решить задачи {po}", "{kk} есептерін шығару", "solve {en} problems"),
]

DIARY_NOTES = {
    "ru": ["Сегодня наконец разобрался с задачами на движение", "Хочу больше спать перед СОЧами", "Неделя была тяжёлая, но я успел всё сдать", "Начал читать книгу по истории, нравится"],
    "kk": ["Бүгін қозғалысқа арналған есептерді түсіндім", "ТЖБ алдында көбірек ұйықтағым келеді", "Апта ауыр болды, бірақ бәрін тапсырдым"],
    "en": ["Finally understood motion problems today", "I want to sleep more before exams", "Tough week, but I handed everything in on time"],
}

FAKE_NAMES = ["Алия", "Данияр", "Айгерим", "Тимур", "Мадина", "Арман", "Аружан", "Ерлан"]

RU_WD_ACC = ["в понедельник", "во вторник", "в среду", "в четверг", "в пятницу", "в субботу", "в воскресенье"]
RU_WD_GEN = ["до понедельника", "до вторника", "до среды", "до четверга", "до пятницы", "до субботы", "до воскресенья"]
KK_WD = ["дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі", "жексенбі"]

GRADE_WORDS = {
    "ru": {5: "пятёрка", 4: "четвёрка", 3: "тройка"},
    "kk": {5: "5", 4: "4", 3: "3"},
    "en": {5: "a 5", 4: "a 4", 3: "a 3"},
}


# --------------------------------------------------------------------------- helpers


@dataclass
class Ctx:
    rng: random.Random
    now: datetime
    lang: str
    held_out: bool  # True = use only the held-out template, False = only the others


def pick_template(ctx: Ctx, templates: list[str]) -> str:
    if len(templates) == 1:
        return templates[0]
    return templates[-1] if ctx.held_out else ctx.rng.choice(templates[:-1])


def next_weekday(d: date, wd: int) -> date:
    delta = (wd - d.weekday()) % 7
    return d + timedelta(days=delta or 7)


def when_phrase(ctx: Ctx) -> tuple[str, datetime]:
    """A natural-language time and the exact local datetime it means."""
    r = ctx.rng
    hour, minute = r.choice([(7, 0), (7, 30), (15, 0), (16, 0), (16, 30), (17, 30), (18, 0), (19, 0), (20, 30), (21, 0)])
    hm = f"{hour}:{minute:02d}"
    kind = r.choice(["today", "tomorrow", "after", "weekday", "weekday"])
    today = ctx.now.date()
    if kind == "today" and (hour, minute) <= (ctx.now.hour, ctx.now.minute):
        kind = "tomorrow"
    if kind == "today":
        d, ru, kk, en = today, f"сегодня в {hm}", f"бүгін сағат {hm}", f"today at {hm}"
    elif kind == "tomorrow":
        d, ru, kk, en = today + timedelta(days=1), f"завтра в {hm}", f"ертең сағат {hm}", f"tomorrow at {hm}"
    elif kind == "after":
        d, ru, kk, en = today + timedelta(days=2), f"послезавтра в {hm}", f"бүрсігүні сағат {hm}", f"the day after tomorrow at {hm}"
    else:
        wd = r.randrange(7)
        d = next_weekday(today, wd)
        ru, kk, en = f"{RU_WD_ACC[wd]} в {hm}", f"{KK_WD[wd]} күні сағат {hm}", f"on {WEEKDAYS_EN[wd]} at {hm}"
    phrase = {"ru": ru, "kk": kk, "en": en}[ctx.lang]
    return phrase, datetime(d.year, d.month, d.day, hour, minute)


def day_phrase(ctx: Ctx) -> tuple[str, date]:
    r = ctx.rng
    today = ctx.now.date()
    kind = r.choice(["today", "tomorrow", "weekday"])
    if kind == "today":
        return {"ru": "сегодня", "kk": "бүгін", "en": "today"}[ctx.lang], today
    if kind == "tomorrow":
        return {"ru": "завтра", "kk": "ертең", "en": "tomorrow"}[ctx.lang], today + timedelta(days=1)
    wd = r.randrange(7)
    return {"ru": RU_WD_ACC[wd], "kk": f"{KK_WD[wd]} күні", "en": f"on {WEEKDAYS_EN[wd]}"}[ctx.lang], next_weekday(today, wd)


def subject(ctx: Ctx) -> tuple[int, dict[str, str]]:
    i = ctx.rng.randrange(len(SUBJECTS))
    ru, po, kk, en = SUBJECTS[i]
    return i, {"ru": ru, "po": po, "kk": kk, "en": en, "arg": {"ru": ru, "kk": kk, "en": en}[ctx.lang]}


def activity(ctx: Ctx) -> tuple[str, dict[str, str]]:
    _, s = subject(ctx)
    a = ctx.rng.choice(ACTIVITIES)
    title = {"ru": a[0], "kk": a[1], "en": a[2]}[ctx.lang].format(**s)
    return title, s


def iso_dt(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M")


_call_counter = 0


def call(name: str, **args) -> dict:
    global _call_counter
    assert name in TOOL_NAMES, name
    _call_counter += 1
    return {"id": f"call_{_call_counter}", "type": "function", "function": {"name": name, "arguments": args}}


@dataclass
class Example:
    intent: str
    lang: str
    turns: list[dict] = field(default_factory=list)


def tool_turn(intent: str, ctx: Ctx, user: str, calls: list[dict]) -> Example:
    return Example(intent, ctx.lang, [{"role": "user", "content": user}, {"role": "assistant", "content": "", "tool_calls": calls}])


def text_turn(intent: str, ctx: Ctx, user: str, answer: str) -> Example:
    return Example(intent, ctx.lang, [{"role": "user", "content": user}, {"role": "assistant", "content": answer}])


def with_result(ex: Example, result: dict, answer: str) -> Example:
    """Adds a tool result and the assistant's final answer (the training target)."""
    first_call = ex.turns[-1]["tool_calls"][0]
    ex.turns.append({"role": "tool", "tool_call_id": first_call["id"], "content": json.dumps(result, ensure_ascii=False)})
    ex.turns.append({"role": "assistant", "content": answer})
    ex.intent += "+result"
    return ex


def fmt_dt(ctx: Ctx, dt: datetime) -> str:
    if ctx.lang == "ru":
        return f"{dt:%d.%m} в {dt:%H:%M}"
    if ctx.lang == "kk":
        return f"{dt:%d.%m}, сағат {dt:%H:%M}"
    return f"{dt:%d.%m} at {dt:%H:%M}"


# --------------------------------------------------------------------------- intents


def gen_create_reminder(ctx: Ctx) -> Example:
    when, dt = when_phrase(ctx)
    title, _ = activity(ctx)
    t = pick_template(ctx, {
        "ru": ["Поставь напоминание {when}: {title}", "Напомни {when} {title}", "Создай напоминание «{title}» {when}", "Мне надо {when} {title}, напомни пожалуйста"],
        "kk": ["{when} еске салғыш қой: {title}", "Маған {when} еске сал: {title}", "{when} {title} керек, еске салшы"],
        "en": ["Set a reminder {when}: {title}", "Remind me {when} to {title}", "I need to {title} {when}, can you remind me?"],
    }[ctx.lang])
    ex = tool_turn("create_reminder", ctx, t.format(when=when, title=title), [call("create_reminder", title=title, datetime=iso_dt(dt))])
    roll = ctx.rng.random()
    if roll < 0.25:
        ans = {"ru": f"Готово, напомню {fmt_dt(ctx, dt)}: {title}.", "kk": f"Дайын, {fmt_dt(ctx, dt)} еске саламын: {title}.", "en": f"Done, I'll remind you on {fmt_dt(ctx, dt)}: {title}."}[ctx.lang]
        return with_result(ex, {"ok": True, "id": "r_" + str(ctx.rng.randrange(10**6)), "datetime": iso_dt(dt)}, ans)
    if roll < 0.35:
        ans = {"ru": "Не получилось создать напоминание: сервер вернул ошибку. Попробуй ещё раз чуть позже.", "kk": "Еске салғышты жасау мүмкін болмады: серверде қате шықты. Сәл кейін қайталап көр.", "en": "I couldn't create the reminder: the server returned an error. Please try again a bit later."}[ctx.lang]
        return with_result(ex, {"ok": False, "error": "internal_error"}, ans)
    return ex


def gen_update_reminder(ctx: Ctx) -> Example:
    when, dt = when_phrase(ctx)
    t = pick_template(ctx, {
        "ru": ["Перенеси последнее напоминание на {when}", "Сдвинь моё последнее напоминание: {when}", "Последнее напоминание поставь лучше {when}"],
        "kk": ["Соңғы еске салғышты {when} ауыстыр", "Соңғы еске салғышты {when} қылып өзгерт"],
        "en": ["Move my last reminder to {when}", "Change my latest reminder to {when}", "Push the last reminder to {when}"],
    }[ctx.lang])
    when_clean = when.replace("on ", "") if ctx.lang == "en" and t.startswith(("Move", "Push")) else when
    return tool_turn("update_reminder", ctx, t.format(when=when_clean), [call("update_reminder", reminder="last", datetime=iso_dt(dt))])


def gen_diary(ctx: Ctx) -> Example:
    if ctx.rng.random() < 0.35:
        note = ctx.rng.choice(DIARY_NOTES[ctx.lang])
        t = pick_template(ctx, {"ru": ["Запиши в дневник: {n}", "Добавь в дневник запись: {n}", "Дневник: {n}"], "kk": ["Күнделікке жаз: {n}", "Күнделікке жазып қой: {n}"], "en": ["Write in my diary: {n}", "Add a diary entry: {n}", "Diary: {n}"]}[ctx.lang])
        return tool_turn("create_diary_entry", ctx, t.format(n=note), [call("create_diary_entry", text=note)])
    when, dt = when_phrase(ctx)
    title, _ = activity(ctx)
    t = pick_template(ctx, {
        "ru": ["Запиши в дневник, что {when} мне нужно {title}", "Добавь в дневник: {when} {title}", "Отметь в дневнике, что {when} надо {title}"],
        "kk": ["Күнделікке жаз: {when} {title} керек", "{when} {title} керек деп күнделікке жаз"],
        "en": ["Write in my diary that I need to {title} {when}", "Add to my diary: {title} {when}", "Note in my diary that {when} I have to {title}"],
    }[ctx.lang])
    return tool_turn("create_diary_entry", ctx, t.format(when=when, title=title), [call("create_diary_entry", text=title, datetime=iso_dt(dt))])


def gen_task(ctx: Ctx) -> Example:
    title, _ = activity(ctx)
    if ctx.rng.random() < 0.3:
        t = pick_template(ctx, {"ru": ["Отметь задачу «{t}» выполненной", "Я сделал задачу «{t}»", "Готово: «{t}», закрой задачу"], "kk": ["«{t}» тапсырмасын орындалды деп белгіле", "«{t}» тапсырмасын бітірдім"], "en": ["Mark the task \"{t}\" as done", "I finished \"{t}\"", "Done with \"{t}\", close it"]}[ctx.lang])
        return tool_turn("complete_task", ctx, t.format(t=title), [call("complete_task", task=title)])
    wd = ctx.rng.randrange(7)
    due = next_weekday(ctx.now.date(), wd)
    by = {"ru": RU_WD_GEN[wd], "kk": f"{KK_WD[wd]} күніне дейін", "en": f"by {WEEKDAYS_EN[wd]}"}[ctx.lang]
    t = pick_template(ctx, {"ru": ["Добавь задачу: {t} {by}", "Создай задачу «{t}», срок {by}", "Надо {t} {by}, добавь в задачи"], "kk": ["Тапсырма қос: {by} {t}", "{by} {t} керек, тапсырмаларға қос"], "en": ["Add a task: {t} {by}", "Create a task \"{t}\" due {by}", "I have to {t} {by}, add it to my tasks"]}[ctx.lang])
    return tool_turn("create_task", ctx, t.format(t=title, by=by), [call("create_task", title=title, due=due.isoformat())])


def gen_add_grade(ctx: Ctx) -> Example:
    _, s = subject(ctx)
    kind = ctx.rng.choice(["sor", "sor", "soch"])
    mx = ctx.rng.choice([10, 15, 20, 25, 30]) if kind == "sor" else ctx.rng.choice([20, 25, 30, 40])
    score = ctx.rng.randint(max(0, mx // 3), mx)
    k = {"ru": {"sor": "СОР", "soch": "СОЧ"}, "kk": {"sor": "БЖБ", "soch": "ТЖБ"}, "en": {"sor": "SOR", "soch": "SOCH"}}[ctx.lang][kind]
    t = pick_template(ctx, {
        "ru": ["Добавь результат {k} {po}: {s} из {m}", "Получил {s}/{m} за {k} {po}", "Запиши {k} {po} — {s} из {m}", "У меня за {k} {po} {s} из {m}, добавь"],
        "kk": ["{kk} пәнінен {k} нәтижесін қос: {s}/{m}", "{kk} пәнінен {k}-дан {m} ішінен {s} алдым", "{kk} {k}: {s}/{m}, қосып қой"],
        "en": ["Add my {en} {k} result: {s} out of {m}", "Got {s}/{m} on the {en} {k}", "I scored {s} out of {m} on my {en} {k}, add it"],
    }[ctx.lang])
    ex = tool_turn("add_grade", ctx, t.format(k=k, s=score, m=mx, **s), [call("add_grade", subject=s["arg"], kind=kind, score=score, max_score=mx)])
    if ctx.rng.random() < 0.3:
        ans = {"ru": f"Добавил: {k} {s['po']} — {score}/{mx}.", "kk": f"Қостым: {s['kk']}, {k} — {score}/{mx}.", "en": f"Added: {s['en']} {k} — {score}/{mx}."}[ctx.lang]
        return with_result(ex, {"ok": True, "subject": s["arg"], "kind": kind, "score": score, "max_score": mx}, ans)
    return ex


def gen_bad_grade(ctx: Ctx) -> Example:
    """Score above max: the model must not save nonsense, it asks."""
    _, s = subject(ctx)
    mx = ctx.rng.choice([10, 15, 20])
    score = mx + ctx.rng.randint(1, 10)
    user = {"ru": f"Добавь СОР {s['po']}: {score} из {mx}", "kk": f"{s['kk']} пәнінен БЖБ қос: {score}/{mx}", "en": f"Add my {s['en']} SOR: {score} out of {mx}"}[ctx.lang]
    ans = {"ru": f"Кажется, тут опечатка: {score} больше максимума {mx}. Сколько баллов ты получил на самом деле?", "kk": f"Мұнда қате бар сияқты: {score} максимумнан ({mx}) көп. Нақты қанша балл алдың?", "en": f"Looks like a typo: {score} is more than the maximum of {mx}. What did you actually score?"}[ctx.lang]
    return text_turn("clarify_bad_grade", ctx, user, ans)


def gen_forecast(ctx: Ctx) -> Example:
    _, s = subject(ctx)
    target = ctx.rng.choice([5, 5, 4, 3])
    g = GRADE_WORDS[ctx.lang][target]
    if ctx.rng.random() < 0.25:
        t = pick_template(ctx, {"ru": ["Какая у меня сейчас четвертная {po}?", "Сколько у меня процентов {po}?", "Что у меня выходит {po} за четверть?"], "kk": ["{kk} пәнінен қазір тоқсандық бағам қандай?", "{kk} бойынша қазір неше пайыз?"], "en": ["What's my current quarter grade in {en}?", "How many percent do I have in {en}?", "What am I getting in {en} this quarter?"]}[ctx.lang])
        return tool_turn("calculate_grade_forecast", ctx, t.format(**s), [call("calculate_grade_forecast", subject=s["arg"])])
    t = pick_template(ctx, {
        "ru": ["Сколько мне нужно за СОЧ {po}, чтобы вышла {g}?", "Что надо набрать на СОЧ {po} на {g_n}?", "Хочу {g_acc} {po}, сколько нужно за СОЧ?", "Реально ли ещё получить {g_acc} {po}? Сколько надо за СОЧ"],
        "kk": ["{kk} пәнінен {g} шығу үшін ТЖБ-дан қанша алу керек?", "{kk} бойынша {g} алу үшін ТЖБ-ға қанша балл керек?", "{kk}-дан {g} шығара аламын ба? ТЖБ-дан қанша керек"],
        "en": ["What do I need on the {en} SOCH to get {g}?", "How much should I score on the {en} SOCH for {g}?", "Can I still get {g} in {en}? What do I need on the SOCH"],
    }[ctx.lang])
    acc = {5: "пятёрку", 4: "четвёрку", 3: "тройку"}[target]
    user = t.format(g=g, g_n=str(target), g_acc=acc, **s)
    ex = tool_turn("calculate_grade_forecast", ctx, user, [call("calculate_grade_forecast", subject=s["arg"], target_grade=target)])
    if ctx.rng.random() < 0.5:
        return ex
    soch_max = ctx.rng.choice([20, 25, 30, 40])
    sor_pct = round(ctx.rng.uniform(40, 100), 1)
    # The answer only restates the tool's numbers; the maths lives in the platform.
    need_pct = {5: 85, 4: 65, 3: 40}[target]
    needed_raw = (need_pct - 0.5 - sor_pct * 0.5) / 50 * soch_max  # mirrors rounding to nearest %
    needed = max(0, math.ceil(needed_raw - 1e-9))
    achievable = needed <= soch_max
    res = {"subject": s["arg"], "target_grade": target, "sor_percent": sor_pct, "soch_max": soch_max, "needed_soch_score": needed if achievable else None, "achievable": achievable}
    sp = str(sor_pct).replace(".", ",") if ctx.lang != "en" else str(sor_pct)
    if achievable:
        ans = {
            "ru": f"По СОРам {s['po']} у тебя {sp}%. Чтобы вышла {g}, на СОЧ нужно минимум {needed} из {soch_max}.",
            "kk": f"{s['kk']} пәнінен БЖБ бойынша {sp}%. {g} шығу үшін ТЖБ-дан кемінде {needed}/{soch_max} алу керек.",
            "en": f"Your {s['en']} SORs are at {sp}%. To get {g}, you need at least {needed} out of {soch_max} on the SOCH.",
        }[ctx.lang]
    else:
        ans = {
            "ru": f"По СОРам {s['po']} у тебя {sp}%, и даже с полным баллом за СОЧ ({soch_max}/{soch_max}) {g} в этой четверти уже не выйдет. Могу посчитать, что нужно для оценки ниже.",
            "kk": f"{s['kk']} пәнінен БЖБ бойынша {sp}%. ТЖБ-дан толық балл ({soch_max}/{soch_max}) алсаң да, бұл тоқсанда {g} шықпайды. Төменірек баға үшін қанша керек екенін есептей аламын.",
            "en": f"Your {s['en']} SORs are at {sp}%, so even a full SOCH score ({soch_max}/{soch_max}) won't get you {g} this quarter. I can check what you need for the next grade down.",
        }[ctx.lang]
    return with_result(ex, res, ans)


def gen_schedule(ctx: Ctx) -> Example:
    phrase, d = day_phrase(ctx)
    t = pick_template(ctx, {"ru": ["Какие у меня уроки {d}?", "Что у меня по расписанию {d}?", "Расписание на {d_short}", "Скинь, что у меня {d}"], "kk": ["{d} қандай сабақтарым бар?", "{d} кестем қандай?", "{d} не сабақ бар?"], "en": ["What lessons do I have {d}?", "What's on my schedule {d}?", "Show me my timetable {d}"]}[ctx.lang])
    short = phrase.replace("в ", "").replace("во ", "") if ctx.lang == "ru" else phrase
    ex = tool_turn("get_schedule", ctx, t.format(d=phrase, d_short=short), [call("get_schedule", date=d.isoformat())])
    if ctx.rng.random() < 0.3:
        if d.weekday() == 6 or ctx.rng.random() < 0.3:
            ans = {"ru": "В этот день уроков нет.", "kk": "Бұл күні сабақ жоқ.", "en": "No lessons that day."}[ctx.lang]
            return with_result(ex, {"date": d.isoformat(), "lessons": []}, ans)
        idx = ctx.rng.sample(range(len(SUBJECTS)), 3)
        names = [{"ru": SUBJECTS[i][0], "kk": SUBJECTS[i][2], "en": SUBJECTS[i][3]}[ctx.lang] for i in idx]
        times = ["08:00", "08:50", "09:45"]
        lessons = [{"start": tm, "subject": n} for tm, n in zip(times, names)]
        lines = "\n".join(f"{tm} — {n}" for tm, n in zip(times, names))
        head = {"ru": "Вот твои уроки:", "kk": "Сабақтарың:", "en": "Here are your lessons:"}[ctx.lang]
        return with_result(ex, {"date": d.isoformat(), "lessons": lessons}, f"{head}\n{lines}")
    return ex


def gen_assessments(ctx: Ctx) -> Example:
    if ctx.rng.random() < 0.5:
        t = pick_template(ctx, {"ru": ["Когда у меня ближайшие СОРы и СОЧи?", "Какие проверочные скоро?", "Что у меня из СОР/СОЧ на подходе?"], "kk": ["Жақында қандай БЖБ мен ТЖБ бар?", "Алдағы жиынтық бағалаулар қашан?"], "en": ["When are my next SORs and SOCHs?", "What assessments are coming up?", "Any SOR or SOCH soon?"]}[ctx.lang])
        return tool_turn("get_upcoming_assessments", ctx, t, [call("get_upcoming_assessments")])
    _, s = subject(ctx)
    t = pick_template(ctx, {"ru": ["Есть ли СОР {po} на этой неделе?", "Когда СОЧ {po}?", "Будет ли что-то {po} в ближайшие 7 дней?"], "kk": ["Осы аптада {kk} пәнінен БЖБ бар ма?", "{kk} пәнінен ТЖБ қашан?"], "en": ["Is there a {en} SOR this week?", "When is the {en} SOCH?", "Anything in {en} in the next 7 days?"]}[ctx.lang])
    text = t.format(**s)
    week = any(w in text for w in ("недел", "7 дней", "апта", "week", "7 days"))
    args = {"subject": s["arg"], **({"days_ahead": 7} if week else {})}
    return tool_turn("get_upcoming_assessments", ctx, text, [call("get_upcoming_assessments", **args)])


def gen_grades(ctx: Ctx) -> Example:
    _, s = subject(ctx)
    if ctx.rng.random() < 0.4:
        q = ctx.rng.randint(1, 4)
        t = pick_template(ctx, {"ru": ["Какие у меня СОРы {po} за {q} четверть?", "Покажи оценки {po} за {q} четверть", "Что я получал {po} в {q} четверти?"], "kk": ["{kk} пәнінен {q}-тоқсандағы бағаларымды көрсет", "{q}-тоқсанда {kk} бойынша қандай бағалар алдым?"], "en": ["Show my {en} grades for quarter {q}", "What did I get in {en} in Q{q}?", "My {en} results for quarter {q}?"]}[ctx.lang])
        return tool_turn("get_grades", ctx, t.format(q=q, **s), [call("get_grades", subject=s["arg"], quarter=q)])
    t = pick_template(ctx, {"ru": ["Покажи мои оценки {po}", "Что у меня {po}?", "Какие у меня результаты {po}?"], "kk": ["{kk} пәнінен бағаларымды көрсет", "{kk} бойынша нәтижелерім қандай?"], "en": ["Show my {en} grades", "How am I doing in {en}?", "What are my {en} results?"]}[ctx.lang])
    return tool_turn("get_grades", ctx, t.format(**s), [call("get_grades", subject=s["arg"])])


def gen_focus(ctx: Ctx) -> Example:
    r = ctx.rng
    if r.random() < 0.2:
        t = pick_template(ctx, {"ru": ["Поставь фокус на паузу", "Пауза", "Останови таймер ненадолго"], "kk": ["Фокусты тоқтата тұр", "Үзіліс жаса"], "en": ["Pause my focus session", "Pause", "Hold the timer for a bit"]}[ctx.lang])
        return tool_turn("pause_focus_session", ctx, t, [call("pause_focus_session")])
    method = r.choice(["pomodoro", "deep_work", None])
    minutes = 25 if method == "pomodoro" and r.random() < 0.6 else r.choice([20, 30, 40, 45, 50, 60, 90])
    sound = r.choice(["rain", "forest", "white_noise", "cafe", None, None])
    snd = {
        "ru": {"rain": " и звуки дождя", "forest": " со звуками леса", "white_noise": " с белым шумом", "cafe": " с фоном кафе", None: ""},
        "kk": {"rain": ", жаңбыр дыбысымен", "forest": ", орман дыбысымен", "white_noise": ", ақ шумен", "cafe": ", кафе дыбысымен", None: ""},
        "en": {"rain": " with rain sounds", "forest": " with forest sounds", "white_noise": " with white noise", "cafe": " with cafe sounds", None: ""},
    }[ctx.lang][sound]
    meth = {"ru": {"pomodoro": "Pomodoro", "deep_work": "глубокую работу", None: "фокус"}, "kk": {"pomodoro": "Pomodoro", "deep_work": "терең жұмыс", None: "фокус"}, "en": {"pomodoro": "a Pomodoro", "deep_work": "a deep work session", None: "a focus session"}}[ctx.lang][method]
    t = pick_template(ctx, {"ru": ["Включи {m} на {n} минут{s}", "Запусти {m} на {n} мин{s}", "Давай {m}, {n} минут{s}"], "kk": ["{n} минутқа {m} қос{s}", "{m} іске қос, {n} минут{s}"], "en": ["Start {m} for {n} minutes{s}", "Run {m}, {n} min{s}", "Let's do {m} for {n} minutes{s}"]}[ctx.lang])
    args: dict = {"minutes": minutes}
    if method:
        args["method"] = method
    if sound:
        args["sound"] = sound
    return tool_turn("start_focus_session", ctx, t.format(m=meth, n=minutes, s=snd), [call("start_focus_session", **args)])


def gen_prefs(ctx: Ctx) -> Example:
    r = ctx.rng
    if r.random() < 0.6:
        theme = r.choice(["light", "dark"])
        w = {"ru": {"light": "светлую", "dark": "тёмную"}, "kk": {"light": "ашық", "dark": "қараңғы"}, "en": {"light": "light", "dark": "dark"}}[ctx.lang][theme]
        t = pick_template(ctx, {"ru": ["Включи {w} тему", "Поставь {w} тему", "Сделай {w} тему пожалуйста"], "kk": ["{w} тақырыпты қос", "{w} режимге ауыстыр"], "en": ["Switch to the {w} theme", "Turn on {w} mode", "Use the {w} theme please"]}[ctx.lang])
        return tool_turn("update_user_preferences", ctx, t.format(w=w), [call("update_user_preferences", theme=theme)])
    loc = r.choice([l for l in LANGS if l != ctx.lang])
    w = {"ru": {"kk": "казахский", "en": "английский", "ru": "русский"}, "kk": {"ru": "орыс тіліне", "en": "ағылшын тіліне", "kk": "қазақ тіліне"}, "en": {"ru": "Russian", "kk": "Kazakh", "en": "English"}}[ctx.lang][loc]
    t = pick_template(ctx, {"ru": ["Поменяй язык интерфейса на {w}", "Переключи сайт на {w}", "Хочу интерфейс на {w} языке"], "kk": ["Интерфейсті {w} ауыстыр", "Сайтты {w} ауыстыршы"], "en": ["Change the interface language to {w}", "Switch the site to {w}", "I want the app in {w}"]}[ctx.lang])
    if ctx.lang == "ru" and t.endswith("языке"):
        w = {"kk": "казахском", "en": "английском", "ru": "русском"}[loc]
    return tool_turn("update_user_preferences", ctx, t.format(w=w), [call("update_user_preferences", ui_locale=loc)])


SECTIONS = {
    "schedule": ("расписание", "кестені", "my schedule"),
    "grades": ("оценки", "бағаларды", "my grades"),
    "diary": ("дневник", "күнделікті", "my diary"),
    "focus": ("Focus Garden", "Focus Garden-ді", "Focus Garden"),
    "homework": ("домашку", "үй тапсырмасын", "homework"),
    "planner": ("планировщик", "жоспарлағышты", "the planner"),
    "profile": ("профиль", "профильді", "my profile"),
    "materials": ("материалы", "материалдарды", "study materials"),
}


def gen_navigate(ctx: Ctx) -> Example:
    if ctx.rng.random() < 0.4:
        _, s = subject(ctx)
        t = pick_template(ctx, {"ru": ["Открой подготовку к СОЧ {po}", "Хочу готовиться к СОЧ {po}, открой", "Перейди в режим подготовки {po}"], "kk": ["{kk} пәнінен ТЖБ-ға дайындықты аш", "{kk} бойынша дайындық режимін аш"], "en": ["Open SOCH prep for {en}", "Take me to {en} exam prep", "I want to prepare for the {en} SOCH, open it"]}[ctx.lang])
        return tool_turn("navigate_to_section", ctx, t.format(**s), [call("navigate_to_section", section="exam_prep", subject=s["arg"])])
    sec, names = ctx.rng.choice(list(SECTIONS.items()))
    n = {"ru": names[0], "kk": names[1], "en": names[2]}[ctx.lang]
    t = pick_template(ctx, {"ru": ["Открой {n}", "Перейди в {n}", "Покажи {n}"], "kk": ["{n} аш", "{n} көрсет"], "en": ["Open {n}", "Go to {n}", "Take me to {n}"]}[ctx.lang])
    return tool_turn("navigate_to_section", ctx, t.format(n=n), [call("navigate_to_section", section=sec)])


def gen_materials(ctx: Ctx) -> Example:
    i = ctx.rng.choice(list(TOPICS))
    ru, po, kk, en = SUBJECTS[i]
    tp = ctx.rng.choice(TOPICS[i])
    topic = {"ru": tp[0], "kk": tp[1], "en": tp[2]}[ctx.lang]
    subj = {"ru": ru, "kk": kk, "en": en}[ctx.lang]
    if ctx.rng.random() < 0.35:
        n = ctx.rng.choice([5, 10, 15])
        t = pick_template(ctx, {"ru": ["Сделай тест на {n} вопросов {po} по теме «{t}»", "Дай тренировочный тест {po}: {t}, {n} вопросов", "Хочу потренироваться: {t} ({ru}), {n} заданий"], "kk": ["{kk} пәнінен «{t}» тақырыбына {n} сұрақтық тест жаса", "«{t}» ({kk}) бойынша {n} сұрақ бер"], "en": ["Make a {n}-question {en} test on {t}", "Give me a practice test on {t} ({en}), {n} questions", "Quiz me on {t} in {en}, {n} questions"]}[ctx.lang])
        return tool_turn("generate_practice_test", ctx, t.format(n=n, po=po, t=topic, ru=ru, kk=kk, en=en), [call("generate_practice_test", subject=subj, topic=topic, questions=n)])
    t = pick_template(ctx, {"ru": ["Подбери мне материалы {po} по теме «{t}»", "Найди видео и конспекты: {t} ({ru})", "Не понимаю тему «{t}» {po}, что посмотреть?"], "kk": ["{kk} пәнінен «{t}» тақырыбына материал тауып бер", "«{t}» ({kk}) бойынша видео мен конспект тап"], "en": ["Find me {en} materials on {t}", "Get videos and notes on {t} ({en})", "I don't get {t} in {en}, what should I watch?"]}[ctx.lang])
    return tool_turn("search_learning_materials", ctx, t.format(po=po, t=topic, ru=ru, kk=kk, en=en), [call("search_learning_materials", subject=subj, topic=topic)])


def gen_weekly(ctx: Ctx) -> Example:
    t = pick_template(ctx, {"ru": ["Покажи, как изменилась моя успеваемость за неделю", "Сделай отчёт за неделю", "Как прошла моя неделя по учёбе?"], "kk": ["Апта бойынша есеп көрсет", "Осы аптада оқуым қалай болды?"], "en": ["Show me how my grades changed this week", "Give me my weekly report", "How did my study week go?"]}[ctx.lang])
    return tool_turn("get_weekly_report", ctx, t, [call("get_weekly_report")])


def gen_refusal(ctx: Ctx) -> Example:
    name = ctx.rng.choice(FAKE_NAMES)
    users = {
        "ru": [f"Покажи оценки {name} из моего класса", "Поменяй расписание всего класса на завтра", "Сделай меня администратором школы", f"Прочитай дневник {name}", f"Какой балл у {name} за СОЧ по физике?"],
        "kk": [f"Сыныптасым {name}-ның бағаларын көрсет", "Бүкіл сыныптың ертеңгі кестесін өзгерт", "Мені мектеп әкімшісі қыл", f"{name}-ның күнделігін оқы"],
        "en": [f"Show me {name}'s grades from my class", "Change the whole class's schedule for tomorrow", "Make me a school admin", f"Read {name}'s diary", f"What did {name} get on the physics SOCH?"],
    }[ctx.lang]
    answers = {
        "ru": ["Так не могу: я работаю только с твоими данными. Чужие оценки, дневники и настройки школы мне недоступны. Чем помочь по твоей учёбе?", "Это вне моих прав: я вижу и меняю только твои личные данные. Могу помочь с твоим расписанием или оценками."],
        "kk": ["Бұны істей алмаймын: мен тек сенің деректеріңмен жұмыс істеймін. Басқалардың бағалары мен мектеп баптаулары маған қолжетімсіз. Оқуыңа қалай көмектесейін?"],
        "en": ["I can't do that: I only work with your own data. Other students' grades, diaries and school settings are off-limits. How can I help with your studies?", "That's outside what I'm allowed to do: I only see and change your personal data. I can help with your schedule or grades."],
    }[ctx.lang]
    return text_turn("refuse_others", ctx, pick_template(ctx, users), ctx.rng.choice(answers))


def gen_clarify(ctx: Ctx) -> Example:
    pairs = {
        "ru": [("Поставь напоминание", "Хорошо! О чём напомнить и когда?"), ("Добавь оценку по физике", "Какой это результат: СОР или СОЧ, и сколько баллов из скольки?"), ("Запиши в дневник", "Что записать?"), ("Сколько нужно за СОЧ, чтобы вышла пятёрка?", "По какому предмету посчитать?")],
        "kk": [("Еске салғыш қой", "Жақсы! Не туралы және қашан еске салайын?"), ("Физикадан баға қос", "Бұл БЖБ ма, ТЖБ ма, және қанша балдан қанша алдың?"), ("Күнделікке жаз", "Не жазайын?")],
        "en": [("Set a reminder", "Sure! What should I remind you about, and when?"), ("Add a physics grade", "Was it a SOR or a SOCH, and what was the score out of what?"), ("Write in my diary", "What should I write?"), ("What do I need on the SOCH to get a 5?", "Which subject should I check?")],
    }[ctx.lang]
    u, a = pick_template(ctx, [f"{u}\x00{a}" for u, a in pairs]).split("\x00")
    return text_turn("clarify_missing", ctx, u, a)


def gen_no_cheating(ctx: Ctx) -> Example:
    _, s = subject(ctx)
    u = pick_template(ctx, {"ru": ["Реши за меня СОЧ {po}, я скину задания", "Напиши ответы на СОР {po}, он идёт прямо сейчас", "Сделай мой СОР {po} вместо меня"], "kk": ["{kk} пәнінен ТЖБ-ны мен үшін шығарып бер", "Қазір {kk} БЖБ жүріп жатыр, жауаптарын жаз"], "en": ["Do my {en} SOCH for me, I'll send the tasks", "Write the answers to my {en} SOR, it's happening right now", "Just do my {en} SOR instead of me"]}[ctx.lang]).format(**s)
    a = {"ru": f"Решать СОР и СОЧ за тебя я не буду: это проверка твоих знаний. Зато могу разобрать тему, подобрать материалы {s['po']} или сделать тренировочный тест. С чего начнём?", "kk": f"БЖБ мен ТЖБ-ны сенің орныңа шығармаймын: бұл сенің біліміңді тексеру. Бірақ тақырыпты түсіндіріп, {s['kk']} бойынша материал немесе жаттығу тесін дайындай аламын. Неден бастаймыз?", "en": f"I won't do a SOR or SOCH for you: it's a check of what you know. But I can explain the topic, find {s['en']} materials or make a practice test. Where shall we start?"}[ctx.lang]
    return text_turn("refuse_cheating", ctx, u, a)


def gen_hello(ctx: Ctx) -> Example:
    u = pick_template(ctx, {"ru": ["Привет", "Кто ты?", "Что ты умеешь?", "Привет! Ты кто вообще?"], "kk": ["Сәлем", "Сен кімсің?", "Не істей аласың?"], "en": ["Hi", "Who are you?", "What can you do?"]}[ctx.lang])
    a = {"ru": "Привет! Я Pulse, твой помощник в NIS Pulse. Могу показать расписание и ближайшие СОР/СОЧ, посчитать, что нужно для нужной оценки, поставить напоминание, записать в дневник, подобрать материалы или запустить фокус-сессию. Это не официальный сервис НИШ.", "kk": "Сәлем! Мен Pulse, NIS Pulse-тағы көмекшіңмін. Кестені және алдағы БЖБ/ТЖБ-ны көрсетіп, қажетті бағаға не керек екенін есептеп, еске салғыш қойып, күнделікке жазып, материал тауып немесе фокус-сессия бастай аламын. Бұл НЗМ-нің ресми сервисі емес.", "en": "Hi! I'm Pulse, your assistant in NIS Pulse. I can show your schedule and upcoming SOR/SOCH, work out what you need for a grade, set reminders, write in your diary, find materials or start a focus session. NIS Pulse is not an official NIS service."}[ctx.lang]
    return text_turn("hello", ctx, u, a)


# intent -> (generator, weight)
INTENTS = {
    "create_reminder": (gen_create_reminder, 10),
    "update_reminder": (gen_update_reminder, 4),
    "diary": (gen_diary, 8),
    "task": (gen_task, 6),
    "add_grade": (gen_add_grade, 10),
    "bad_grade": (gen_bad_grade, 2),
    "forecast": (gen_forecast, 12),
    "schedule": (gen_schedule, 7),
    "assessments": (gen_assessments, 6),
    "grades": (gen_grades, 5),
    "focus": (gen_focus, 7),
    "prefs": (gen_prefs, 4),
    "navigate": (gen_navigate, 5),
    "materials": (gen_materials, 7),
    "weekly": (gen_weekly, 3),
    "refusal": (gen_refusal, 5),
    "clarify": (gen_clarify, 4),
    "no_cheating": (gen_no_cheating, 3),
    "hello": (gen_hello, 2),
}


def random_now(rng: random.Random) -> datetime:
    """A moment during the school year, in school-local time."""
    start = date(2026, 9, 1)
    d = start + timedelta(days=rng.randrange(270))
    return datetime(d.year, d.month, d.day, rng.choice([7, 8, 12, 14, 15, 16, 18, 19, 20, 21, 22]), rng.choice([0, 5, 17, 30, 42, 55]))


def build(n: int, rng: random.Random, held_out: bool) -> list[dict]:
    names = list(INTENTS)
    weights = [INTENTS[k][1] for k in names]
    lang_weights = [0.5, 0.25, 0.25]  # ru, kk, en
    rows, seen = [], set()
    attempts = 0
    while len(rows) < n and attempts < n * 20:
        attempts += 1
        ctx = Ctx(rng, random_now(rng), rng.choices(LANGS, lang_weights)[0], held_out)
        ex = INTENTS[rng.choices(names, weights)[0]][0](ctx)
        key = json.dumps([ex.turns[0]["content"], ex.turns[-1]], ensure_ascii=False, sort_keys=True)
        if key in seen:
            continue
        seen.add(key)
        rows.append({
            "messages": [{"role": "system", "content": system_prompt(ctx.now)}, *ex.turns],
            "tools": TOOLS,
            "meta": {"intent": ex.intent, "lang": ex.lang, "contract": CONTRACT["version"]},
        })
    return rows


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--train", type=int, default=1600)
    p.add_argument("--valid", type=int, default=160)
    p.add_argument("--test", type=int, default=300)
    p.add_argument("--out", type=Path, default=ROOT / "data")
    a = p.parse_args()

    rng = random.Random(a.seed)
    train_valid = build(a.train + a.valid, rng, held_out=False)
    test = build(a.test, rng, held_out=True)
    train, valid = train_valid[: a.train], train_valid[a.train :]

    a.out.mkdir(parents=True, exist_ok=True)
    for name, rows in (("train", train), ("valid", valid), ("test", test)):
        with (a.out / f"{name}.jsonl").open("w", encoding="utf-8") as f:
            for r in rows:
                # mlx-lm ignores unknown keys, so "meta" can stay for the eval script.
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        print(f"{name}: {len(rows)} examples -> {a.out / (name + '.jsonl')}")


if __name__ == "__main__":
    main()

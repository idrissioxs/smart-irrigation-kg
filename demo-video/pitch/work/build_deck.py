"""Fill the Hack Bishkek 2026 pitch template for Smart Irrigation KG (track Lalafo).

Run from demo-video/pitch/work:  python build_deck.py
Input: template.pptx (copy of the organisers' template). Output: ../smart-irrigation-kg-pitch.pptx
Prints ASCII only.
"""
import copy
from pathlib import Path

import qrcode
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches, Pt

HERE = Path(__file__).parent
SHOTS = HERE.parent.parent / "01-product" / "screenshots"
OUT = HERE.parent / "smart-irrigation-kg-pitch.pptx"
DEMO_URL = "https://smart-irrigation-kg.onrender.com"
DEMO_LABEL = "smart-irrigation-kg.onrender.com"
FOOTER = "HACK BISHKEK 2026 · SMART IRRIGATION KG"

prs = Presentation(HERE / "template.pptx")


def shape(slide, sid):
    for s in slide.shapes:
        if s.shape_id == sid:
            return s
    raise KeyError(sid)


def set_text(sh, *paras):
    """Replace text keeping the first run's formatting. Each argument is one paragraph."""
    tf = sh.text_frame
    ps = tf.paragraphs
    proto = copy.deepcopy(ps[0]._p)
    for p in ps[1:]:
        p._p.getparent().remove(p._p)
    first = True
    for text in paras:
        if first:
            p_el = ps[0]._p
            first = False
        else:
            p_el = copy.deepcopy(proto)
            tf._txBody.append(p_el)
        runs = p_el.findall("{http://schemas.openxmlformats.org/drawingml/2006/main}r")
        for r in runs[1:]:
            p_el.remove(r)
        runs[0].find("{http://schemas.openxmlformats.org/drawingml/2006/main}t").text = text


def set_size(sh, pt):
    for p in sh.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(pt)


def move(sh, x=None, y=None, w=None, h=None):
    if x is not None: sh.left = Inches(x)
    if y is not None: sh.top = Inches(y)
    if w is not None: sh.width = Inches(w)
    if h is not None: sh.height = Inches(h)


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


def crop_png(src, box, dst):
    Image.open(src).crop(box).save(dst)
    return dst


def picture(slide, path, x, y, w=None, h=None):
    pic = slide.shapes.add_picture(str(path), Inches(x), Inches(y),
                                   Inches(w) if w else None, Inches(h) if h else None)
    return pic


def duplicate(src):
    """Copy a slide (shapes + image relationships) to the end of the deck."""
    new = prs.slides.add_slide(src.slide_layout)
    for ph in list(new.shapes):
        ph._element.getparent().remove(ph._element)
    rid_map = {}
    for rid, rel in src.part.rels.items():
        if rel.reltype.endswith("/image"):
            rid_map[rid] = new.part.relate_to(rel._target, rel.reltype)
    tree = new.shapes._spTree
    for el in list(src.shapes._spTree)[2:]:  # skip nvGrpSpPr and grpSpPr
        el = copy.deepcopy(el)
        for blip in el.xpath(".//a:blip"):
            old = blip.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
            if old in rid_map:
                blip.set("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed", rid_map[old])
        tree.append(el)
    return new


s = list(prs.slides)
flow = duplicate(s[3])          # new slide, moved after "Solution" at the end
honest_bar = [copy.deepcopy(shape(s[3], i)._element) for i in (16, 17, 18)]
# ---------- 2. Title ----------
t = s[1]
set_text(shape(t, 5), "HACK BISHKEK 2026 · ТРЕК LALAFO")
set_text(shape(t, 6), "SMART IRRIGATION KG")
set_text(shape(t, 7), "Подсказывает фермерам, когда и сколько поливать")
move(shape(t, 7), w=11.9)
set_text(shape(t, 8), "Команда Lightning: Идрис · Амантур · Али · Билал · Ханболот · Торогелди")
notes(t, "Мы команда Lightning. Smart Irrigation KG подсказывает фермеру в Кыргызстане, когда и сколько "
         "поливать, и замечает возможные потери воды. Нас шесть человек.")

# ---------- 3. Problem + evidence ----------
p = s[2]
set_text(shape(p, 3), "ДО 2,3 МЛРД М³ ПОЛИВНОЙ ВОДЫ В ГОД ТЕРЯЕТСЯ ПО ПУТИ К ПОЛЮ — "
                      "А ФЕРМЕРУ НУЖНО РЕШАТЬ, КОГДА И СКОЛЬКО ПОЛИВАТЬ")
set_text(shape(p, 6), "5")
set_text(shape(p, 7), "ДОКАЗАТЕЛЬСТВ")
set_text(shape(p, 8), "Открытые данные Службы водных ресурсов КР и ФАО. Интервью с фермерами — "
                      "следующий шаг.")
move(shape(p, 8), h=0.9)
# quote box moved up to align with the evidence card
for sid, dy in ((9, 3.14), (10, 3.14)):
    move(shape(p, sid), y=dy)
set_text(shape(p, 11), "«У нас порядка от 30% до 50% потери воды. "
                       "Это все из-за старых каналов и ирригационных систем»")
move(shape(p, 11), y=3.30)
set_text(shape(p, 12), "А. СОКЕЕВ, ДИРЕКТОР СЛУЖБЫ ВОДНЫХ РЕСУРСОВ КР · 02.02.2023")
move(shape(p, 12), y=3.98)
ev = shape(p, 13)
set_text(ev,
         "2 · Потери при транспортировке в руслах, каналах и сооружениях — 1,7–2,3 млрд м³ в год "
         "(water.gov.kg)",
         "3 · Всего республика потребляет 10–12 млрд м³ воды в год (water.gov.kg)",
         "4 · Около 93 % забираемой воды идёт на сельское хозяйство (ФАО, профиль страны AQUASTAT)",
         "5 · Межхозяйственных каналов — 5 786,7 км: следить за потерями вручную трудно (water.gov.kg)")
move(ev, y=4.60, w=7.17, h=1.75)
set_size(ev, 12)
for para in ev.text_frame.paragraphs:
    para.space_after = Pt(5)
    for r in para.runs:
        r.font.italic = False
        r.font.color.rgb = RGBColor(0x2E, 0x2A, 0x5C)
set_text(shape(p, 15), FOOTER)
notes(p, "Около 40 секунд. Служба водных ресурсов оценивает потери в каналах в 30–50 %: "
         "это 1,7–2,3 млрд кубометров в год при общем потреблении 10–12 млрд. "
         "Почти вся забираемая вода идёт на сельское хозяйство. Значит, решение о поливе на каждом "
         "поле и контроль потерь напрямую влияют на воду. "
         "Честно: интервью с фермерами мы ещё не проводили — это первый шаг пилота.")

# ---------- 4. Solution ----------
r = s[3]
set_text(shape(r, 3), "SMART IRRIGATION KG ГОВОРИТ ФЕРМЕРУ, КОГДА И СКОЛЬКО ПОЛИВАТЬ")
cards = [
    (6, 7, "СОВЕТ ПО ПОЛИВУ", "Объём, время и длительность полива; дождь — «Отложить»",
     "04-field-sokuluk-water-now.png", (420, 313, 1020, 500)),
    (10, 11, "«ПОЧЕМУ ТАК?»", "Каждый шаг расчёта и источник каждого числа",
     "05b-field-sokuluk-why-steps.png", (440, 630, 1040, 880)),
    (14, 15, "ПОТЕРИ ВОДЫ", "Расход выше ожидаемого — предупреждение с уверенностью",
     "10b-water-loss-alert-open.png", (423, 423, 1023, 637)),
]
for i, (tid, did, title, desc, shot, box) in enumerate(cards):
    set_text(shape(r, tid), title)
    d = shape(r, did)
    set_text(d, desc)
    move(d, h=0.5)
    png = crop_png(SHOTS / shot, box, HERE / f"card{i + 1}.png")
    picture(r, png, shape(r, tid).left / 914400, 3.95, w=3.40)
set_text(shape(r, 18), "В отличие от полива по графику: водный баланс поля, объяснение и контроль потерь.")
set_text(shape(r, 20), FOOTER)
notes(r, "Около 30 секунд. Три функции: совет по поливу — сколько, когда и как долго, с учётом дождя; "
         "«Почему так?» — расчёт по шагам; потери воды — предупреждение, а не доказанная утечка, "
         "проверка на месте. Отличие от полива по графику: считаем реальный водный баланс поля.")

# ---------- 5. How it works ----------
h = s[4]
set_text(shape(h, 6), "Фермер")
set_text(shape(h, 10), "Сайт для телефона и ПК · RU / KG / EN")
set_text(shape(h, 14), "FastAPI · PostgreSQL", "погода Open-Meteo")
set_text(shape(h, 18), "Баланс FAO-56", "аномалии расхода")
set_text(shape(h, 22), "Расчёт ET0 и Kc по FAO-56 для культуры, почвы и стадии роста; прогноз дождя; "
                       "правила для аномалий расхода с уровнем уверенности. AI не нужен — "
                       "ассистент отвечает только по данным полей.")
move(shape(h, 22), h=1.2)
set_text(shape(h, 26), "30 автотестов проходят: формулы FAO-56 (включая пример 8 из FAO-56), "
                       "решения, аномалии, приём IoT-данных. Демо проверено командой 17.12. "
                       "На реальном поле ещё не проверяли.")
move(shape(h, 26), h=1.2)
set_text(shape(h, 27), "Стек: Next.js · FastAPI · PostgreSQL")
move(shape(h, 27), w=3.9)
set_text(shape(h, 28), "GitHub: github.com/idrissioxs/smart-irrigation-kg")
move(shape(h, 28), x=4.95, w=4.6)
set_text(shape(h, 30), FOOTER)
notes(h, "Около 30 секунд. Фермер открывает сайт с телефона. Сервер берёт погоду из Open-Meteo, "
         "данные датчиков через открытый API и считает водный баланс по FAO-56. "
         "Датчики в демо симулированы; начать можно и без них. 30 автотестов проверяют формулы и решения.")

# ---------- 6. Demo ----------
d = s[5]
pill = shape(d, 4)
set_text(pill, DEMO_LABEL)
move(pill, w=3.7)
qr_ph = shape(d, 5)
qr = qrcode.QRCode(border=1, box_size=12)
qr.add_data(DEMO_URL)
qr.make(fit=True)
qr.make_image(fill_color="black", back_color="white").save(HERE / "qr.png")
picture(d, HERE / "qr.png", qr_ph.left / 914400 + 0.16, qr_ph.top / 914400 + 0.16, w=2.9, h=2.9)
qr_ph._element.getparent().remove(qr_ph._element)
set_text(shape(d, 7), FOOTER)
notes(d, "Переключитесь на живой сайт: Панель → Сокулук «Полить сейчас» → «Почему так?» → Сузак "
         "«Отложить: ожидается дождь» → «Потери воды». Сайт на Render просыпается до 30 секунд — "
         "откройте заранее. Запасной вариант: demo-video/output/smart-irrigation-kg-demo-voice.mp4.")

# ---------- 7. Results ----------
res = s[6]
set_text(shape(res, 6), "30/30")
set_text(shape(res, 7), "АВТОТЕСТОВ")
set_text(shape(res, 8), "Расчёты и решения проходят тесты; демо прошли по всем разделам 17.12. "
                        "С фермерами ещё не тестировали.")
move(shape(res, 8), h=1.4)
set_text(shape(res, 11), "≈1 млн га")
set_text(shape(res, 12), "ОРОШАЕМЫХ ЗЕМЕЛЬ")
set_text(shape(res, 13), "Площадь, оснащённая для орошения в Кыргызстане, — около 1 млн га "
                         "(ФАО AQUASTAT). Хозяйства на этих землях — наши пользователи.")
move(shape(res, 13), h=1.4)
set_text(shape(res, 16), "ПИЛОТ")
set_text(shape(res, 18), "Сезон полива 2027: проверить советы на поле одного фермера и подключить "
                         "настоящий датчик. Нужны: фермер-партнёр и датчик влажности.")
move(shape(res, 18), h=1.4)
set_text(shape(res, 20), FOOTER)
notes(res, "Около 30 секунд. Проверено: 30 автотестов и прогон демо командой. "
           "Честно: с фермерами не тестировали, данные датчиков симулированы. "
           "Следующий шаг — пилот у одного фермера в сезон полива.")

# ---------- 8. Team (5 cards -> 6) ----------
tm = s[7]
set_text(shape(tm, 3), "КОМАНДА LIGHTNING")
people = [
    ("ИДРИС", "Лидер (CEO), PM, Scrum Master · идея, задачи, Jira"),
    ("АМАНТУР", "Аналитик · проблема, пользователи, MoSCoW"),
    ("АЛИ", "Дизайнер · экраны и пометки данных"),
    ("БИЛАЛ", "Разработчик · сайт и публикация на Render"),
    ("ХАНБОЛОТ", "Расчёты и данные · FAO-56, погода, симуляция"),
    ("ТОРОГЕЛДИ", "Тестировщик и спикер · проверка демо, выступление"),
]
groups = [(4, 5, 6, 7), (8, 9, 10, 11), (12, 13, 14, 15), (16, 17, 18, 19), (20, 21, 22, 23)]
# clone the last card for the 6th person
next_id = max(sh.shape_id for sh in tm.shapes) + 1
clone_ids = []
for sid in groups[-1]:
    el = copy.deepcopy(shape(tm, sid)._element)
    el.xpath(".//p:cNvPr")[0].set("id", str(next_id))  # shape ids must stay unique
    tm.shapes._spTree.append(el)
    clone_ids.append(next_id)
    next_id += 1
x0, total_w, gap = 0.89, 11.55, 0.14
cw = (total_w - gap * 2) / 3
all_cards = [[shape(tm, i) for i in g] for g in groups]
cloned = [shape(tm, i) for i in clone_ids]
all_cards.append(cloned)
for i, (bg, top, name, desc) in enumerate(all_cards):
    x = x0 + (i % 3) * (cw + gap)
    y = 1.35 + (i // 3) * 0.98
    move(bg, x=x, y=y, w=cw, h=0.86)
    move(top, x=x, y=y, w=cw)
    move(name, x=x + 0.16, y=y + 0.14, w=cw - 0.32)
    move(desc, x=x + 0.16, y=y + 0.42, w=cw - 0.32, h=0.36)
    set_text(name, people[i][0])
    set_text(desc, people[i][1])
move(shape(tm, 24), y=3.45)
link = shape(tm, 25)
set_text(link, DEMO_LABEL)
move(link, x=(13.333 - 3.7) / 2, y=4.98, w=3.7)
notes(tm, "Каждый участник одной фразой называет свой вклад, затем вопросы. "
          "Частые вопросы: «Это реальная экономия?» — нет, на поле ещё не проверяли; "
          "«Это доказанная утечка?» — нет, предупреждение с уровнем уверенности.")


# ---------- NEW: advice follows the data (after Solution) ----------
f = flow
set_text(shape(f, 2), "КАК ЭТО РАБОТАЕТ · НА ДЕМО-ДАННЫХ")
set_text(shape(f, 3), "СОВЕТ МЕНЯЕТСЯ ВМЕСТЕ С ДАННЫМИ")
steps = [
    (6, 7, "ВЛАЖНОСТЬ 15 %", "→ «Полить сейчас»: объём, начало, длительность",
     "09c-simulator-sokuluk-15-water-now.png"),
    (10, 11, "ВЛАЖНОСТЬ 29 %", "→ «Полив не нужен»: дефицита влаги нет",
     "09b-simulator-sokuluk-29-not-needed.png"),
    (14, 15, "ДОЖДЬ В ПРОГНОЗЕ", "→ «Отложить»: 9 мм осадков в ближайшие 2 суток",
     "07-field-suzak-postpone-rain.png"),
]
for i, (tid, did, title, desc, shot) in enumerate(steps):
    set_text(shape(f, tid), title)
    d = shape(f, did)
    set_text(d, desc)
    move(d, h=0.5)
    png = crop_png(SHOTS / shot, (418, 173, 900, 375), HERE / f"flow{i + 1}.png")
    picture(f, png, shape(f, tid).left / 914400, 3.95, w=3.40)
set_text(shape(f, 17), "ЧЕСТНО")
set_text(shape(f, 18), "Датчики симулированы, погода — демо-прогноз. Расчёт настоящий: водный баланс поля.")
set_text(shape(f, 20), FOOTER)
notes(f, "Около 20 секунд. Это главный момент демо: двигаем влажность в симуляторе — совет меняется. "
         "15 % — «Полить сейчас», 29 % — «Полив не нужен». На другом поле в прогнозе дождь — "
         "система советует отложить. Датчики симулированы, но расчёт по FAO-56 настоящий.")

# ---------- results: shorter cards + honesty bar ----------
for sid in (4, 5, 9, 10, 14, 15):
    move(shape(res, sid), h=2.95)
nid = max(sh_.shape_id for sh_ in res.shapes) + 1
for el in honest_bar:
    el.xpath(".//p:cNvPr")[0].set("id", str(nid))  # unique shape ids
    nid += 1
    res.shapes._spTree.append(el)
bar_bg, bar_label, bar_text = [res.shapes[len(res.shapes) - 3 + k] for k in range(3)]
for sh_, y in ((bar_bg, 5.45), (bar_label, 5.65), (bar_text, 5.63)):
    move(sh_, y=y)
set_text(bar_label, "СТАТУС")
set_text(bar_text, "Рабочий MVP: запущен локально и на Render. Тест с фермерами — первый шаг пилота.")

# ---------- drop the instruction slide (1) ----------
sld_ids = prs.slides._sldIdLst
new_id = sld_ids[-1]
sld_ids.remove(new_id)
sld_ids.insert(4, new_id)   # after instruction, title, problem, solution
first = sld_ids[0]
prs.part.drop_rel(first.rId)
sld_ids.remove(first)

prs.save(OUT)
print("saved", OUT.name, "slides:", len(prs.slides))

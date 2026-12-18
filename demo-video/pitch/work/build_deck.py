"""Fill the Hack Bishkek 2026 pitch template for Smart Irrigation KG (track Urban Mobility & Environment).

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
set_text(shape(t, 5), "HACK BISHKEK 2026 · ТРЕК URBAN MOBILITY & ENVIRONMENT")
set_text(shape(t, 6), "SMART IRRIGATION KG")
set_text(shape(t, 7), "Говорит фермеру, когда и сколько поливать")
move(shape(t, 7), w=11.9)
set_text(shape(t, 8), "Команда Lightning: Идрис · Амантур · Али · Билал · Ханболот · Торогелди")
notes(t, "≈10 с. «Мы команда Lightning. Smart Irrigation KG говорит фермеру, когда и сколько поливать, "
         "и замечает, если вода уходит не туда.»")

# ---------- 3. Problem + evidence ----------
p = s[2]
set_text(shape(p, 3), "22 ИЗ 24 ОПРОШЕННЫХ ФЕРМЕРОВ", "ПРОШЛЫМ ЛЕТОМ НЕ ХВАТИЛО ВОДЫ")
set_text(shape(p, 6), "24")
set_text(shape(p, 7), "ОТВЕТА ОПРОСА")
set_text(shape(p, 8), "Google Forms на кыргызском, 7 областей, 17.12.2026. Плюс данные Службы водных ресурсов.")
move(shape(p, 8), h=0.9)
# quote box moved up to align with the evidence card
for sid, dy in ((9, 3.14), (10, 3.14)):
    move(shape(p, sid), y=dy)
set_text(shape(p, 11), "«Долго ждал очередь на воду и потратил очень много воды»")
move(shape(p, 11), y=3.30)
set_text(shape(p, 12), "ОТВЕТ УЧАСТНИКА ОПРОСА · ПЕРЕВОД С КЫРГЫЗСКОГО · 12.2026")
move(shape(p, 12), y=3.98)
ev = shape(p, 13)
set_text(ev,
         "13 из 24 решают, когда поливать, только по очереди или по обычному сроку",
         "10 из 24 — главная трудность: вода пришла поздно, долго ждали очередь",
         "17 из 24 поливают по арыкам и бороздам",
         "В каналах теряется 30–50 % воды — директор Службы водных ресурсов (kaktus.media, 2023)")
move(ev, y=4.60, w=7.17, h=1.75)
set_size(ev, 14)
for para in ev.text_frame.paragraphs:
    para.space_after = Pt(5)
    for r in para.runs:
        r.font.italic = False
        r.font.color.rgb = RGBColor(0x2E, 0x2A, 0x5C)
set_text(shape(p, 15), FOOTER)
notes(p, "≈30 с. «Мы опросили людей с поливными участками в семи областях — 24 ответа. "
         "22 из 24 прошлым летом не хватило воды. 13 решают, когда поливать, только по очереди "
         "или по привычному сроку. А в каналах, по словам Службы водных ресурсов, теряется 30–50 % воды.» "
         "Если спросят: опрос онлайн, выборка небольшая, интервью ещё не проводили. "
         "Ещё факты: потери 1,7–2,3 млрд м³ в год (water.gov.kg).")

# ---------- 4. Solution ----------
r = s[3]
set_text(shape(r, 3), "КОГДА И СКОЛЬКО ПОЛИВАТЬ")
cards = [
    (6, 7, "СКОЛЬКО И КОГДА", "Объём воды, время старта, длительность",
     "04-field-sokuluk-water-now.png", (420, 313, 1020, 500)),
    (10, 11, "«ПОЧЕМУ ТАК?»", "Расчёт по шагам — совету можно доверять",
     "05b-field-sokuluk-why-steps.png", (440, 630, 1040, 880)),
    (14, 15, "ПОТЕРИ ВОДЫ", "Сигнал, если воды ушло больше нормы",
     "10b-water-loss-alert-open.png", (423, 423, 1023, 637)),
]
for i, (tid, did, title, desc, shot, box) in enumerate(cards):
    set_text(shape(r, tid), title)
    d = shape(r, did)
    set_text(d, desc)
    move(d, h=0.5)
    png = crop_png(SHOTS / shot, box, HERE / f"card{i + 1}.png")
    picture(r, png, shape(r, tid).left / 914400, 3.95, w=3.40)
set_text(shape(r, 18), "Не по сроку или очереди, а по погоде и почве — и с объяснением каждого совета.")
set_text(shape(r, 20), FOOTER)
notes(r, "≈25 с. «Фермер видит три вещи. Сколько воды и когда начать. Почему так — весь расчёт по шагам. "
         "И сигнал, если воды ушло больше нормы. Это не доказанная утечка — повод проверить канал.»")

# ---------- 5. How it works ----------
h = s[4]
set_text(shape(h, 6), "Фермер")
set_text(shape(h, 10), "Сайт", "RU / KG / EN")
set_text(shape(h, 14), "Погода + почва", "+ датчики")
set_text(shape(h, 18), "Методика ФАО", "(FAO-56)")
set_text(shape(h, 22), "Считает, сколько воды ушло из почвы, по погоде и культуре. "
                       "Учитывает дождь. Замечает расход выше нормы. Без «чёрного ящика».")
move(shape(h, 22), h=1.2)
set_text(shape(h, 26), "30 из 30 автотестов: формулы ФАО, решения, сигналы о потерях. "
                       "На реальном поле ещё не проверяли.")
move(shape(h, 26), h=1.2)
set_text(shape(h, 27), "Стек: Next.js · FastAPI · PostgreSQL")
move(shape(h, 27), w=3.9)
set_text(shape(h, 28), "GitHub: github.com/idrissioxs/smart-irrigation-kg")
move(shape(h, 28), x=4.95, w=4.6)
set_text(shape(h, 30), FOOTER)
notes(h, "≈20 с. «Фермер открывает сайт с телефона. Мы берём погоду, тип почвы и культуру, "
         "по возможности — датчик, и считаем по международной методике ФАО. Датчик не обязателен.»")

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
notes(d, "≈2 мин. Один сценарий: Панель → Сокулук «Полить сейчас» → «Почему так?» → Сузак "
         "«Отложить: ожидается дождь» → «Потери воды». Сайт на Render просыпается до 30 секунд — "
         "откройте заранее. Запасной вариант: demo-video/output/smart-irrigation-kg-demo-voice.mp4.")

# ---------- 7. Results ----------
res = s[6]
set_text(shape(res, 6), "21 из 24")
set_text(shape(res, 7), "ГОТОВЫ ПОПРОБОВАТЬ")
set_text(shape(res, 8), "Ответ в опросе — ещё не реальное использование. Из них 4 — только бесплатно.")
move(shape(res, 8), h=1.4)
set_text(shape(res, 11), "≈1 млн га")
set_text(shape(res, 12), "ОРОШАЕМЫХ ЗЕМЕЛЬ")
set_text(shape(res, 13), "Столько земли в стране орошается (ФАО). Каждому полю нужен ответ: "
                         "когда и сколько.")
move(shape(res, 13), h=1.4)
set_text(shape(res, 16), "1 · 1 · 1")
set_text(shape(res, 18), "Дешёвый тест: 1 фермер, 1 датчик, 1 сезон 2027. Проверим, следует ли он "
                         "подсказкам, когда вода идёт по очереди.")
move(shape(res, 18), h=1.4)
set_text(shape(res, 20), FOOTER)
notes(res, "≈25 с. «21 из 24 ответили, что пользовались бы такой подсказкой — четверо только бесплатно. "
           "Это пока ответ, а не использование. Поэтому следующий шаг дешёвый: один фермер, один датчик, "
           "один сезон — проверим, следует ли он подсказкам, когда вода идёт по очереди.»")

# ---------- 8. Team (5 cards -> 6) ----------
tm = s[7]
set_text(shape(tm, 3), "КОМАНДА LIGHTNING")
people = [
    ("ИДРИС", "Лидер, PM · идея и задачи"),
    ("АМАНТУР", "Аналитик · проблема и приоритеты"),
    ("АЛИ", "Дизайнер · экраны"),
    ("БИЛАЛ", "Разработчик · сайт и запуск онлайн"),
    ("ХАНБОЛОТ", "Данные · расчёт по ФАО, погода"),
    ("ТОРОГЕЛДИ", "Тестирование и выступление"),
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
notes(tm, "≈20 с. Каждый говорит одну фразу о своём вкладе. "
          "Частые вопросы: «Это реальная экономия?» — нет, на поле ещё не проверяли; "
          "«Это доказанная утечка?» — нет, предупреждение с уровнем уверенности.")


# ---------- NEW: advice follows the data (after Solution) ----------
f = flow
set_text(shape(f, 2), "КАК ЭТО РАБОТАЕТ · НА ДЕМО-ДАННЫХ")
set_text(shape(f, 3), "СОВЕТ МЕНЯЕТСЯ ВМЕСТЕ С ДАННЫМИ")
steps = [
    (6, 7, "ВЛАЖНОСТЬ 15 %", "→ «Полить сейчас»",
     "09c-simulator-sokuluk-15-water-now.png"),
    (10, 11, "ВЛАЖНОСТЬ 29 %", "→ «Полив не нужен»",
     "09b-simulator-sokuluk-29-not-needed.png"),
    (14, 15, "ДОЖДЬ В ПРОГНОЗЕ", "→ «Отложить: ожидается дождь»",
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
set_text(shape(f, 18), "Датчики пока симулированы. Расчёт — настоящий, по методике ФАО.")
set_text(shape(f, 20), FOOTER)
notes(f, "≈15 с. «Совет не заготовлен — он считается. Сухо — поливай. Влажно — не нужно. "
         "Дождь в прогнозе — подожди.»")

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
set_text(bar_text, "Рабочий MVP уже онлайн. Нужен один фермер-партнёр — и тест начнётся весной.")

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

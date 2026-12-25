"""Builds the 60-place review list. Coordinates come from Overture Maps
(places_04_2026, CDLA-Permissive-2.0 / Apache-2.0); descriptions are ours.
Run: python3 docs/places/build-review.py <output.html>"""
import html, json, pathlib, sys

# id | الاسم | النوع | خط العرض | خط الطول | الوصف | له مصدر حديث (2025-2026)؟ | ملاحظة
R = """
national-museum-riyadh|المتحف الوطني السعودي|landmarks|24.64759|46.71037|تاريخ الجزيرة العربية من البدايات إلى توحيد المملكة، في قاعات كبيرة ومرتبة. جنبه ساحات وحدائق مركز الملك عبدالعزيز التاريخي.|1|
masmak-palace|قصر المصمك|landmarks|24.63111|46.71333|حصن طيني في وسط الرياض ارتبط باسترداد الملك عبدالعزيز للمدينة عام 1902. اليوم متحف، وسوق الزل قريب منه.|1|
at-turaif|حي الطريف|landmarks|24.73435|46.57623|قلب الدرعية القديمة ومقر الدولة السعودية الأولى، ومسجل في قائمة اليونسكو. بيوته الطينية أحلى وقت الغروب.|0|عندنا "بوابة الدرعية" بنفس المنطقة
murabba-palace|قصر المربع|landmarks|24.64650|46.70930|قصر الملك عبدالعزيز خارج أسوار الرياض القديمة، بعمارة نجدية. قريب من المتحف الوطني وتزورهم مع بعض.|0|ما لقيت خبر حديث عن الزيارة
kingdom-sky-bridge|جسر المشاهدة ببرج المملكة|landmarks|24.71137|46.67431|جسر على ارتفاع حوالي 300 متر يوريك الرياض من فوق. الغروب أجمل وقت، ويزحم نهاية الأسبوع.|1|
bujairi-terrace|مطل البجيري|food|24.73672|46.57827|مطاعم وكافيهات بجلسات خارجية تطل على حي الطريف في الدرعية.|1|
wadi-hanifa|وادي حنيفة|nature|24.57088|46.72289|وادي طويل غرب الرياض فيه ممرات مشي ونخيل وجلسات. مناسب للعوائل وقت الشتاء.|0|الموقع على متنزه سد الحجر
king-abdullah-park-malaz|حديقة الملك عبدالله بالملز|nature|24.66650|46.73712|حديقة واسعة في الملز فيها مسطحات خضراء ومضمار مشي ونافورة.|0|
souq-al-zal|سوق الزل|shopping|24.63102|46.71362|من أقدم أسواق الرياض. تلقى فيه البشوت والسجاد والعود والتحف القديمة.|0|
riyadh-park|الرياض بارك|shopping|24.75645|46.62975|مجمع تجاري كبير شمال الرياض، فيه محلات ومطاعم وسينما.|0|
u-walk|يو ووك|shopping|24.73755|46.62974|ممشى مفتوح فيه محلات ومطاعم وكافيهات، ويحلى بالليل.|0|
najd-village|القرية النجدية|food|24.69768|46.66916|أكل نجدي في جلسات بطابع القرية القديمة. حاصل على بيب غورماند من دليل ميشلان 2026.|1|لها أكثر من فرع
suhail-riyadh|سهيل الرياض|food|24.75027|46.62322|أطباق سعودية بتقديم عصري وجلسة راقية.|0|
takya-diriyah|تكية|food|24.73672|46.57827|مطبخ سعودي حديث من مناطق المملكة، وجلسته الخارجية في البجيري بالدرعية.|1|الموقع على مدخل البجيري تقريبًا
lusin-riyadh|لوسين|food|24.69773|46.68338|مطبخ أرمني معروف في الرياض، ومناسب للعشاء والمناسبات.|1|
mama-noura|ماما نورة|food|24.72423|46.65655|شاورما وعصيرات وأكل سريع يعرفه أهل الرياض من سنين.|0|لها أكثر من فرع
al-romansiah|الرومانسية|food|24.75635|46.67562|مندي ومظبي وكبسة بأسعار مناسبة للعوائل والجمعات.|0|لها أكثر من فرع
camel-step|خطوة جمل|cafe|24.76942|46.69094|محمصة وكافيه من أوائل المحلات السعودية في القهوة المختصة.|1|لها أكثر من فرع
elixir-bunn|إكسير البن|cafe|24.73421|46.61064|قهوة مختصة محمصة محليًا، وجلسة هادية.|1|لها أكثر من فرع
half-million|هاف مليون|cafe|24.73321|46.64894|كافيه سعودي منتشر، معروف بالقهوة الباردة والطلب من السيارة.|1|لها أكثر من فرع
nasseef-house|بيت نصيف|landmarks|21.48399|39.18764|بيت حجازي قديم في قلب البلد، نزل فيه الملك عبدالعزيز لما دخل جدة. واجهته ورواشينه من أجمل ما في المنطقة.|0|تأكد هل الدخول متاح
king-fahd-fountain|نافورة الملك فهد|landmarks|21.51566|39.14505|من أعلى النوافير في العالم، وتشوفها من كورنيش جدة. تطلع أحلى مع الإضاءة بالليل.|0|
al-rahma-mosque|مسجد الرحمة|landmarks|21.64881|39.10087|المسجد المعروف بالمسجد العائم على كورنيش جدة، لأن البحر يحيط به وقت المد.|0|
hayy-jameel|حي جميل|landmarks|21.63149|39.12933|مجمع ثقافي فيه معارض فنية وسينما وكافيهات وورش.|0|
teamlab-jeddah|تيم لاب بلا حدود|experiences|21.49484|39.18300|متحف فن رقمي في جدة التاريخية، تمشي وسط أعمال من الضوء والحركة. احجز قبل لا تروح.|1|
fakieh-aquarium|فقيه أكواريوم|experiences|21.57227|39.10963|أحياء بحرية وعروض دلافين على كورنيش جدة، ومناسب للأطفال.|0|
jeddah-waterfront|واجهة جدة البحرية|nature|21.59564|39.10602|ممشى طويل على البحر فيه جلسات وألعاب أطفال ومسارات دراجات.|0|
souq-al-alawi|سوق العلوي|shopping|21.48427|39.18687|سوق شعبي قديم في البلد: بهارات وعطور وأقمشة وهدايا.|0|
red-sea-mall|رد سي مول|shopping|21.62892|39.11203|من أكبر مولات جدة، شمال المدينة وقريب من الكورنيش.|0|
mall-of-arabia-jeddah|العرب مول|shopping|21.63254|39.15560|مول كبير قريب من المطار، فيه محلات ومطاعم وألعاب.|0|
albaik-jeddah|البيك|food|21.59574|39.20456|الدجاج البروستد الأشهر في جدة. لازم تجربه مع صوص الثوم.|0|لها أكثر من فرع
twina-seafood|توينا|food|21.52892|39.15931|أسماك طازجة تختارها بنفسك وتنطبخ لك بالطريقة اللي تبيها.|0|
khayal-jeddah|مطعم خيال|food|21.60961|39.14116|مشاوي ومقبلات تركية وشرقية، ومناسب للعوائل.|0|
al-nakheel-jeddah|مطعم النخيل|food|21.56429|39.11173|أكل لبناني ومشاوي في جلسات مفتوحة قريبة من البحر.|1|
byblos-jeddah|بيبلوس|food|21.52900|39.15873|مطبخ لبناني للغداء والعشاء.|0|
brew92|برو 92|cafe|21.57304|39.14348|محمصة وكافيه جداوي معروف بالقهوة المختصة.|0|لها أكثر من فرع
medd-cafe|مقهى ومحمصة مد|cafe|21.64501|39.10349|قهوة مختصة وجلسة هادية شمال جدة، ومناسب للشغل والدراسة.|0|
cup-and-couch|كب آند كاوتش|cafe|21.59638|39.14530|كافيه ومحمصة بجلسات مريحة.|0|
ritz-carlton-jeddah|ريتز كارلتون جدة|hotels|21.52487|39.15170|فندق فخم على الكورنيش قريب من نافورة الملك فهد.|0|
shangri-la-jeddah|شانغريلا جدة|hotels|21.62311|39.10784|فندق فخم بإطلالة على البحر الأحمر، شمال الكورنيش.|0|
dadan|دادان|landmarks|26.64707|37.91607|عاصمة مملكتي دادان ولحيان قديمًا. تشتهر بمقابر الأسود المنحوتة في الجبل.|1|يحتاج حجز
jabal-ikmah|جبل عكمة|landmarks|26.68776|37.90224|وادي مليان نقوش قديمة على الصخر، ويسمونه المكتبة المفتوحة.|1|يحتاج حجز
musa-bin-nusayr-castle|قلعة موسى بن نصير|landmarks|26.62575|37.91536|قلعة فوق البلدة القديمة، تطلع لها بدرج وتشوف الواحة والبلدة من فوق.|0|
harrat-viewpoint|مطل حرة عويرض|nature|26.63210|37.89750|إطلالة على العلا كلها من فوق الحرة البركانية. الدخول مجاني، وخذ معك جاكيت لأن الجو أبرد من تحت.|1|
jabal-ithlib|جبل إثلب|nature|26.81651|37.95314|جبل صخري داخل الحِجر، فيه ممر ضيق ومجلس منحوت من أيام الأنباط.|0|الدخول مع جولة الحِجر
alula-zipline|زيبلاين العلا|experiences|26.66744|37.84455|انزلاق بالحبل لمسافة 1.5 كيلو فوق صخور العلا. الحجز قبل مطلوب.|1|
suhail-alula|سهيل العلا|food|26.62452|37.91440|أكل سعودي في البلدة القديمة، بجلسة خارجية حلوة بالليل.|1|بعض مطاعم العلا موسمية
maraya-social|مرايا سوشيال|food|26.74301|37.86637|مطعم فوق سطح قاعة مرايا بإطلالة على الجبال من كل جهة. احجز قبل.|1|يقفل أيام من الأسبوع
saffron-alula|سفرون|food|26.75536|37.86289|مطبخ تايلندي داخل منتجع بانيان تري في وادي عشار.|1|
entrecote-alula|أونتركوت كافيه دو باري|food|26.62538|37.91382|ستيك وبطاطس على الطريقة الفرنسية، في البلدة القديمة بالعلا.|1|
heart-of-oasis|قلب الواحة|food|26.62101|37.92458|جلسة وسط نخيل واحة العلا، للأكل والقهوة والراحة بعد الجولات.|0|تأكد من الموسم
salt-alula|سولت العلا|food|26.68859|37.98004|برجر وآيس كريم قريب من جبل الفيل، حلو وقت الغروب.|1|تأكد من الموسم
pink-camel|بينك كامل|cafe|26.63196|37.91360|حلويات ومخبوزات وقهوة في الجديدة بالعلا.|0|رجع يفتح في 2025
alrahba-cafe|مقهى الرحبة|cafe|26.62735|37.91318|قهوة وجلسة في الجديدة قريبة من البلدة القديمة.|0|تأكد من الموسم
joontos-alula|جونتوس|food|26.62426|37.91636|مطعم داخل دار طنطورة في البلدة القديمة. حاصل على بيب غورماند من دليل ميشلان 2026.|1|
chedi-hegra|شيدي الحِجر|hotels|26.81042|37.95215|فندق فخم داخل منطقة الحِجر الأثرية، قريب من محطة سكة الحجاز القديمة.|0|
dar-tantora|دار طنطورة|hotels|26.62436|37.91635|بيوت طينية مرممة صارت فندق داخل البلدة القديمة.|0|
shaden-resort|منتجع شادن|hotels|26.65618|37.96233|فلل ومسبح بين الجبال الصخرية، ومناسب للعوائل.|1|
cloud7-alula|كلاود 7 العلا|hotels|26.55027|37.94317|سكن عصري وعملي جنوب العلا.|0|
sahary-alula|منتجع سهاري العلا|hotels|26.65901|38.00059|مخيم وغرف وسط الصحراء، وسماء صافية للنجوم.|0|
"""
TYPE = dict(food="مطعم", cafe="كافيه", landmarks="معلم", nature="طبيعة", shopping="تسوّق", experiences="تجربة", hotels="فندق")
CITY = [("riyadh", "الرياض"), ("jeddah", "جدة"), ("alula", "العلا")]

rows = [l.split("|") for l in R.strip().splitlines()]
assert len(rows) == 60 and all(len(r) == 8 for r in rows), [len(r) for r in rows]
assert len({r[0] for r in rows}) == 60 and all(r[2] in TYPE for r in rows)
places = [dict(n=i + 1, id=r[0], name=r[1], type=r[2], latitude=float(r[3]), longitude=float(r[4]), description=r[5],
               recentSource=r[6] == "1", note=r[7], destinationId=CITY[i // 20][0]) for i, r in enumerate(rows)]
box = dict(riyadh=(24.45, 25.05, 46.35, 46.95), jeddah=(21.25, 21.85, 39.05, 39.35), alula=(26.3, 27.1, 37.6, 38.4))
for p in places:
    a, b, c, d = box[p["destinationId"]]
    assert a < p["latitude"] < b and c < p["longitude"] < d, p["id"]
pathlib.Path(__file__).with_name("review-60.json").write_text(json.dumps(places, ensure_ascii=False, indent=1) + "\n", encoding="utf8")

out = ["""<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>قائمة الأماكن للمراجعة</title><style>
:root{color-scheme:light dark;--b:#f6f8fd;--s:#fff;--t:#14172b;--m:#5d6480;--l:#dfe5f2;--p:#0a4fe0;--w:#8a5a00}
@media(prefers-color-scheme:dark){:root{--b:#0e1120;--s:#181c30;--t:#eef1fb;--m:#a3abc7;--l:#2a3050;--p:#8fb1ff;--w:#f0c069}}
body{margin:0;background:var(--b);color:var(--t);font:16px/1.7 -apple-system,"SF Arabic","Segoe UI",Tahoma,sans-serif}
main{max-width:720px;margin:auto;padding:24px 16px 48px}h1{font-size:24px;margin:0 0 8px}h2{font-size:20px;margin:32px 0 12px}p{margin:0}
.lead{color:var(--m)}article{display:flex;gap:12px;background:var(--s);border:1px solid var(--l);border-radius:12px;padding:12px 14px;margin-bottom:8px}
.n{min-width:28px;font-weight:700;color:var(--p);font-size:18px}.b{flex:1;min-width:0}h3{font-size:16px;margin:0}.k{color:var(--m);font-weight:400;font-size:14px}
.f{font-size:14px;color:var(--m)}.w{color:var(--w)}.ok{color:var(--p);font-weight:700}a{color:var(--p)}</style></head><body><main>
<h1>قائمة الـ60 مكان للمراجعة</h1><p class="lead">كل مكان له رقم. أرسل لي أرقام اللي ما تبيها، مثل: "احذف 4 و 38". ما انضاف منها شي للتطبيق.</p><p class="lead" style="margin-top:8px">علامة ✓ يعني لقينا له مصدر حديث من 2025 أو 2026. الباقي مكانه موجود في الخريطة المفتوحة، بس ما تأكدنا إنه فاتح اليوم.</p>"""]
for cid, cname in CITY:
    out.append(f"<h2>{cname}</h2>")
    for p in (x for x in places if x["destinationId"] == cid):
        e = html.escape
        note = f' · <span class="w">{e(p["note"])}</span>' if p["note"] else ""
        url = f'https://www.google.com/maps/search/?api=1&amp;query={p["latitude"]},{p["longitude"]}'
        out.append(f'<article><div class="n">{p["n"]}</div><div class="b"><h3>{e(p["name"])} <span class="k">· {TYPE[p["type"]]}</span>{" <span class=ok>✓</span>" if p["recentSource"] else ""}</h3><p>{e(p["description"])}</p><p class="f"><a href="{url}" target="_blank" rel="noopener">شوف موقعه</a>{note}</p></div></article>')
out.append('<p class="f" style="margin-top:24px">المواقع من بيانات Overture Maps المفتوحة (أبريل 2026)، والوصف من كتابتنا.</p></main></body></html>')
pathlib.Path(sys.argv[1]).write_text("\n".join(out), encoding="utf8")
from collections import Counter
print({c: dict(Counter(TYPE[p["type"]] for p in places if p["destinationId"] == c)) for c, _ in CITY}, sum(p["recentSource"] for p in places))

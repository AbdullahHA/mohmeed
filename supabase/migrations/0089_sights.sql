-- 26 sights and malls for Riyadh, Jeddah and AlUla, chosen by the owner from
-- docs/places/review-60.json (no restaurants, cafés or hotels for now).
-- Locations: Overture Maps, April 2026. Rating 0 means "not rated yet": app
-- 1.0.2 and later show no stars for it, older versions show 0.0, so run this
-- after 1.0.2 is out. Photos are added from the dashboard.
--
-- Safe to re-run: a place that is already there is left as it is.

insert into public.places (id, destination_id, name, description, type, latitude, longitude, image_url, rating, price_level, category)
select v.id, v.destination_id, v.name, v.description, v.type, v.latitude, v.longitude, '', 0, 1, ''
from (values
  ('national-museum-riyadh', 'riyadh', 'المتحف الوطني السعودي', 'تاريخ الجزيرة العربية من البدايات إلى توحيد المملكة، في قاعات كبيرة ومرتبة. جنبه ساحات وحدائق مركز الملك عبدالعزيز التاريخي.', 'landmarks', 24.64759, 46.71037),
  ('masmak-palace', 'riyadh', 'قصر المصمك', 'حصن طيني في وسط الرياض ارتبط باسترداد الملك عبدالعزيز للمدينة عام 1902. اليوم متحف، وسوق الزل قريب منه.', 'landmarks', 24.63111, 46.71333),
  ('at-turaif', 'riyadh', 'حي الطريف', 'قلب الدرعية القديمة ومقر الدولة السعودية الأولى، ومسجل في قائمة اليونسكو. بيوته الطينية أحلى وقت الغروب.', 'landmarks', 24.73435, 46.57623),
  ('kingdom-sky-bridge', 'riyadh', 'جسر المشاهدة ببرج المملكة', 'جسر على ارتفاع حوالي 300 متر يوريك الرياض من فوق. الغروب أجمل وقت، ويزحم نهاية الأسبوع.', 'landmarks', 24.71137, 46.67431),
  ('bujairi-terrace', 'riyadh', 'مطل البجيري', 'ساحة وممشى وجلسات خارجية تطل على حي الطريف التاريخي في الدرعية.', 'experiences', 24.73672, 46.57827),
  ('wadi-hanifa', 'riyadh', 'وادي حنيفة', 'وادي طويل غرب الرياض فيه ممرات مشي ونخيل وجلسات. مناسب للعوائل وقت الشتاء.', 'nature', 24.57088, 46.72289),
  ('king-abdullah-park-malaz', 'riyadh', 'حديقة الملك عبدالله بالملز', 'حديقة واسعة في الملز فيها مسطحات خضراء ومضمار مشي ونافورة.', 'nature', 24.6665, 46.73712),
  ('souq-al-zal', 'riyadh', 'سوق الزل', 'من أقدم أسواق الرياض. تلقى فيه البشوت والسجاد والعود والتحف القديمة.', 'shopping', 24.63102, 46.71362),
  ('riyadh-park', 'riyadh', 'الرياض بارك', 'مجمع تجاري كبير شمال الرياض، فيه محلات ومطاعم وسينما.', 'shopping', 24.75645, 46.62975),
  ('u-walk', 'riyadh', 'يو ووك', 'ممشى مفتوح فيه محلات ومطاعم وكافيهات، ويحلى بالليل.', 'shopping', 24.73755, 46.62974),
  ('nasseef-house', 'jeddah', 'بيت نصيف', 'بيت حجازي قديم في قلب البلد، نزل فيه الملك عبدالعزيز لما دخل جدة. واجهته ورواشينه من أجمل ما في المنطقة.', 'landmarks', 21.48399, 39.18764),
  ('king-fahd-fountain', 'jeddah', 'نافورة الملك فهد', 'من أعلى النوافير في العالم، وتشوفها من كورنيش جدة. تطلع أحلى مع الإضاءة بالليل.', 'landmarks', 21.51566, 39.14505),
  ('al-rahma-mosque', 'jeddah', 'مسجد الرحمة', 'المسجد المعروف بالمسجد العائم على كورنيش جدة، لأن البحر يحيط به وقت المد.', 'landmarks', 21.64881, 39.10087),
  ('hayy-jameel', 'jeddah', 'حي جميل', 'مجمع ثقافي فيه معارض فنية وسينما وكافيهات وورش.', 'landmarks', 21.63149, 39.12933),
  ('teamlab-jeddah', 'jeddah', 'تيم لاب بلا حدود', 'متحف فن رقمي في جدة التاريخية، تمشي وسط أعمال من الضوء والحركة. احجز قبل لا تروح.', 'experiences', 21.49484, 39.183),
  ('fakieh-aquarium', 'jeddah', 'فقيه أكواريوم', 'أحياء بحرية وعروض دلافين على كورنيش جدة، ومناسب للأطفال.', 'experiences', 21.57227, 39.10963),
  ('jeddah-waterfront', 'jeddah', 'واجهة جدة البحرية', 'ممشى طويل على البحر فيه جلسات وألعاب أطفال ومسارات دراجات.', 'nature', 21.59564, 39.10602),
  ('souq-al-alawi', 'jeddah', 'سوق العلوي', 'سوق شعبي قديم في البلد: بهارات وعطور وأقمشة وهدايا.', 'shopping', 21.48427, 39.18687),
  ('red-sea-mall', 'jeddah', 'رد سي مول', 'من أكبر مولات جدة، شمال المدينة وقريب من الكورنيش.', 'shopping', 21.62892, 39.11203),
  ('mall-of-arabia-jeddah', 'jeddah', 'العرب مول', 'مول كبير قريب من المطار، فيه محلات ومطاعم وألعاب.', 'shopping', 21.63254, 39.1556),
  ('dadan', 'alula', 'دادان', 'عاصمة مملكتي دادان ولحيان قديمًا. تشتهر بمقابر الأسود المنحوتة في الجبل.', 'landmarks', 26.64707, 37.91607),
  ('jabal-ikmah', 'alula', 'جبل عكمة', 'وادي مليان نقوش قديمة على الصخر، ويسمونه المكتبة المفتوحة.', 'landmarks', 26.68776, 37.90224),
  ('musa-bin-nusayr-castle', 'alula', 'قلعة موسى بن نصير', 'قلعة فوق البلدة القديمة، تطلع لها بدرج وتشوف الواحة والبلدة من فوق.', 'landmarks', 26.62575, 37.91536),
  ('harrat-viewpoint', 'alula', 'مطل حرة عويرض', 'إطلالة على العلا كلها من فوق الحرة البركانية. الدخول مجاني، وخذ معك جاكيت لأن الجو أبرد من تحت.', 'nature', 26.6321, 37.8975),
  ('jabal-ithlib', 'alula', 'جبل إثلب', 'جبل صخري داخل الحِجر، فيه ممر ضيق ومجلس منحوت من أيام الأنباط.', 'nature', 26.81651, 37.95314),
  ('alula-zipline', 'alula', 'زيبلاين العلا', 'انزلاق بالحبل لمسافة 1.5 كيلو فوق صخور العلا. الحجز قبل مطلوب.', 'experiences', 26.66744, 37.84455)
) as v (id, destination_id, name, description, type, latitude, longitude)
join public.destinations d on d.id = v.destination_id
on conflict (id) do nothing;

select destination_id as "المدينة", count(*) as "عدد الأماكن"
from public.places where destination_id in ('riyadh', 'jeddah', 'alula') group by 1 order by 1;

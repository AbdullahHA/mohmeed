-- Trip packages (product-roadmap-brainstorm.md item 17, "باقات تجارب
-- متخصصة") — curated themed experience bundles, e.g. a full away-match
-- weekend: hotel near the stadium + restaurant + transport tips. Admin
-- hand-edited content to start (per the brainstorm note: "يحتاج محتوى
-- محرَّر يدويًا بالبداية قبل الأتمتة"), surfaced read-only to end users.
--
-- Shape mirrors public.curated_lists (0040): admin-managed, publicly
-- readable only while "active", everything else admin-only. destination_id
-- follows the exact same not-null/on-delete-cascade relationship places
-- already has to destinations (0001_init.sql) — a package is scoped to one
-- destination and is meaningless without it, same reasoning as places.
--
-- Admin write uses the is_admin() security-definer helper (0057) rather
-- than inlining `profiles.is_admin` directly, per house convention for new
-- policies. No per-role scoping (unlike destinations/places' owner/editor/
-- mod split in 0047) since this is a brand-new admin-web page not yet
-- wired into PAGE_ROLES — any later role scoping is an admin-web decision,
-- not an RLS one, and can be layered on with ALTER POLICY without
-- touching this shape.
--
-- Safe to re-run: idempotent.

create table if not exists public.trip_packages (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 150),
  description text not null check (char_length(description) between 1 and 2000),
  destination_id text not null references public.destinations (id) on delete cascade,
  image_url text not null,
  -- Ordered list of itinerary steps, e.g.
  -- [{"step": 1, "title": "...", "note": "..."}, ...] — intentionally
  -- freeform jsonb (no fixed schema) since step content/count varies a lot
  -- per package and this is edited by hand through admin-web, not
  -- generated from a rigid form.
  itinerary jsonb not null default '[]'::jsonb,
  category text not null default 'عام' check (char_length(category) between 1 and 50),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.trip_packages enable row level security;

drop policy if exists "active trip packages are publicly readable" on public.trip_packages;
create policy "active trip packages are publicly readable" on public.trip_packages for select
  using (is_active = true);

drop policy if exists "admins manage trip packages" on public.trip_packages;
create policy "admins manage trip packages" on public.trip_packages for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create index if not exists trip_packages_destination_id_idx on public.trip_packages (destination_id);

-- Seed exactly one real example so there's something to show immediately.
-- Picks whatever destination already sort-ranks first in the live table
-- instead of guessing a specific destination id (destinations are seeded
-- by hand through admin-web, not via migration, so no id here is safe to
-- assume) — and only inserts if this exact example doesn't already exist,
-- so re-running this migration never duplicates it.
insert into public.trip_packages (title, description, destination_id, image_url, itinerary, category, is_active, sort_order)
select
  'عطلة نهاية أسبوع مباراة كاملة',
  'باقة تجربة متكاملة ليوم المباراة: فندق قريب من الملعب، مطعم مقترح قبل المباراة، ونصائح مواصلات توصّلك وترجعك بدون ما تتعب من الزحمة.',
  d.id,
  d.image_url,
  '[
    {"title": "تسجيل الوصول بفندق قريب من الملعب", "time": "قبل المباراة بيوم", "description": "يفضّل الوصول قبل يوم المباراة بيوم كامل لتفادي ازدحام يوم المباراة نفسه"},
    {"title": "عشاء بمطعم قريب قبل المباراة", "time": "قبل المباراة بساعتين", "description": "احجز الطاولة قبل موعد المباراة بساعتين على الأقل عشان توصل بوقت مريح"},
    {"title": "التوجه للملعب", "time": "قبل المباراة بساعة", "description": "فضّل تطبيقات المواصلات أو المشي إن كانت المسافة قريبة — السيارات الخاصة تتعطل بزحمة الملعب"},
    {"title": "العودة للفندق بعد المباراة", "time": "بعد صافرة النهاية", "description": "الزحمة تكون في ذروتها أول نصف ساعة بعد صافرة النهاية، فخلك صبور أو أخّر خروجك شوي"}
  ]'::jsonb,
  'مباريات',
  true,
  0
from public.destinations d
where not exists (
  select 1 from public.trip_packages tp where tp.title = 'عطلة نهاية أسبوع مباراة كاملة'
)
order by d.sort_order
limit 1;

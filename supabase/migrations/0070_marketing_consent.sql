-- Marketing consent (product-roadmap-brainstorm.md item 9, PDPL compliance
-- review in docs/daily-audit-log.md 2026-12-22) — supports a per-channel
-- opt-in UI another agent is building in parallel. PDPL requires separate,
-- explicit consent per channel (never one blanket toggle), so each channel
-- gets its own boolean + the timestamp + privacy-policy version the user
-- was shown *at the moment they opted that specific channel in* — not one
-- shared timestamp/version for all three, since a user can flip channels
-- independently at different times under different policy versions.
--
-- The compliance review explicitly dropped "save other platforms' account
-- IDs (e.g. TikTok handles) for targeting" — not included here, and must
-- not be added without a formal legal review first (see that log entry).
--
-- RLS mirrors the exact profile_id/auth.uid() pattern from 0068/0069: a
-- single "for all" policy, no admin bypass and no public-read policy at
-- all — this is PDPL consent evidence, strictly private to its owner, and
-- nothing elsewhere in the schema needs to read another user's consent
-- row (admin-web's future marketing tooling should go through an explicit
-- aggregate RPC later if that's ever needed, not a raw table grant).
--
-- Safe to re-run: idempotent.

create table if not exists public.marketing_consent (
  profile_id uuid primary key references public.profiles (id) on delete cascade,

  email_opt_in boolean not null default false,
  email_consented_at timestamptz,
  email_policy_version text check (email_policy_version is null or char_length(email_policy_version) <= 50),

  sms_opt_in boolean not null default false,
  sms_consented_at timestamptz,
  sms_policy_version text check (sms_policy_version is null or char_length(sms_policy_version) <= 50),

  ad_audience_opt_in boolean not null default false,
  ad_audience_consented_at timestamptz,
  ad_audience_policy_version text check (ad_audience_policy_version is null or char_length(ad_audience_policy_version) <= 50),

  updated_at timestamptz not null default now(),

  -- Structural guardrail: a channel can never be recorded as "opted in"
  -- without evidence of when and against which policy version — makes it
  -- impossible to end up with a true opt-in flag that has no consent trail.
  constraint marketing_consent_email_evidence check (
    email_opt_in = false or (email_consented_at is not null and email_policy_version is not null)
  ),
  constraint marketing_consent_sms_evidence check (
    sms_opt_in = false or (sms_consented_at is not null and sms_policy_version is not null)
  ),
  constraint marketing_consent_ad_audience_evidence check (
    ad_audience_opt_in = false or (ad_audience_consented_at is not null and ad_audience_policy_version is not null)
  )
);

alter table public.marketing_consent enable row level security;

drop policy if exists "users manage their own marketing consent" on public.marketing_consent;
create policy "users manage their own marketing consent" on public.marketing_consent for all
  to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

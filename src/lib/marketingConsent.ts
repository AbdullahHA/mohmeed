import { supabase } from './supabase';

// PDPL requirement (see docs/daily-audit-log.md, 2026-12-22 entry): each
// marketing channel needs its own explicit opt-in, default OFF, with a
// recorded consent timestamp — never one blanket toggle.
export type MarketingChannel = 'email' | 'smsWhatsapp' | 'adTargeting';

export type MarketingConsent = {
  email: boolean;
  smsWhatsapp: boolean;
  adTargeting: boolean;
};

export const DEFAULT_MARKETING_CONSENT: MarketingConsent = {
  email: false,
  smsWhatsapp: false,
  adTargeting: false,
};

// Bumped whenever the opt-in copy/scope changes meaningfully, so a stored
// consent timestamp can be matched back to the policy text the user
// actually saw when they opted in.
export const MARKETING_CONSENT_POLICY_VERSION = 1;

// Real shape of the `marketing_consent` table (supabase/migrations/0070_marketing_consent.sql):
// one row per profile (profile_id is the primary key), a boolean + its own
// consented-at timestamp + its own policy version per channel — each
// channel can be toggled independently at a different time under a
// different policy version, so there's no single shared timestamp/version.
type MarketingConsentRow = {
  profile_id: string;
  email_opt_in: boolean;
  email_consented_at: string | null;
  email_policy_version: string | null;
  sms_opt_in: boolean;
  sms_consented_at: string | null;
  sms_policy_version: string | null;
  ad_audience_opt_in: boolean;
  ad_audience_consented_at: string | null;
  ad_audience_policy_version: string | null;
};

const CHANNEL_COLUMNS: Record<
  MarketingChannel,
  { optIn: keyof MarketingConsentRow; at: keyof MarketingConsentRow; version: keyof MarketingConsentRow }
> = {
  email: { optIn: 'email_opt_in', at: 'email_consented_at', version: 'email_policy_version' },
  smsWhatsapp: { optIn: 'sms_opt_in', at: 'sms_consented_at', version: 'sms_policy_version' },
  adTargeting: { optIn: 'ad_audience_opt_in', at: 'ad_audience_consented_at', version: 'ad_audience_policy_version' },
};

export async function getMarketingConsent(profileId: string): Promise<MarketingConsent> {
  const { data, error } = await supabase
    .from('marketing_consent')
    .select('email_opt_in, sms_opt_in, ad_audience_opt_in')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (error || !data) return DEFAULT_MARKETING_CONSENT;
  return {
    email: !!data.email_opt_in,
    smsWhatsapp: !!data.sms_opt_in,
    adTargeting: !!data.ad_audience_opt_in,
  };
}

// Saved the instant a toggle flips — same instant-save pattern as the
// biometric lock switch, no separate "save" button. The table's check
// constraints require a non-null consented-at + policy-version whenever
// opt_in is true, so both are always written together with the flag.
export async function setMarketingConsent(
  profileId: string,
  channel: MarketingChannel,
  enabled: boolean
): Promise<boolean> {
  const { optIn, at, version } = CHANNEL_COLUMNS[channel];
  const { error } = await supabase.from('marketing_consent').upsert(
    {
      profile_id: profileId,
      [optIn]: enabled,
      [at]: enabled ? new Date().toISOString() : null,
      [version]: enabled ? String(MARKETING_CONSENT_POLICY_VERSION) : null,
    },
    { onConflict: 'profile_id' }
  );
  return !error;
}

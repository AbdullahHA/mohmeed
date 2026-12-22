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

// Assumed shape of the `marketing_consent` table being built in parallel
// tonight: one row per profile, a boolean + timestamp column per channel,
// plus the policy version in effect when that row was last written.
// profile_id is the unique/conflict key (one row per profile).
type MarketingConsentRow = {
  profile_id: string;
  email_consent: boolean;
  email_consent_at: string | null;
  sms_whatsapp_consent: boolean;
  sms_whatsapp_consent_at: string | null;
  ad_targeting_consent: boolean;
  ad_targeting_consent_at: string | null;
  policy_version: number;
};

const CHANNEL_COLUMNS: Record<MarketingChannel, { value: keyof MarketingConsentRow; at: keyof MarketingConsentRow }> = {
  email: { value: 'email_consent', at: 'email_consent_at' },
  smsWhatsapp: { value: 'sms_whatsapp_consent', at: 'sms_whatsapp_consent_at' },
  adTargeting: { value: 'ad_targeting_consent', at: 'ad_targeting_consent_at' },
};

export async function getMarketingConsent(profileId: string): Promise<MarketingConsent> {
  const { data, error } = await supabase
    .from('marketing_consent')
    .select('email_consent, sms_whatsapp_consent, ad_targeting_consent')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (error || !data) return DEFAULT_MARKETING_CONSENT;
  return {
    email: !!data.email_consent,
    smsWhatsapp: !!data.sms_whatsapp_consent,
    adTargeting: !!data.ad_targeting_consent,
  };
}

// Saved the instant a toggle flips — same instant-save pattern as the
// biometric lock switch, no separate "save" button.
export async function setMarketingConsent(
  profileId: string,
  channel: MarketingChannel,
  enabled: boolean
): Promise<boolean> {
  const { value, at } = CHANNEL_COLUMNS[channel];
  const { error } = await supabase.from('marketing_consent').upsert(
    {
      profile_id: profileId,
      [value]: enabled,
      [at]: enabled ? new Date().toISOString() : null,
      policy_version: MARKETING_CONSENT_POLICY_VERSION,
    },
    { onConflict: 'profile_id' }
  );
  return !error;
}

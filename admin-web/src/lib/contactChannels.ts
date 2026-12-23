export type ContactKey =
  | 'whatsapp' | 'phone' | 'email' | 'hours'
  | 'instagram' | 'x' | 'tiktok' | 'snapchat' | 'youtube' | 'linkedin' | 'facebook';

const latinDigits = (text: string) =>
  text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

// What each account's page address looks like, so a pasted link works too.
const HOSTS: Partial<Record<ContactKey, RegExp>> = {
  instagram: /(^|\.)instagram\.com$/,
  x: /(^|\.)(x|twitter)\.com$/,
  tiktok: /(^|\.)tiktok\.com$/,
  snapchat: /(^|\.)snapchat\.com$/,
  youtube: /(^|\.)youtube\.com$/,
  linkedin: /(^|\.)linkedin\.com$/,
  facebook: /(^|\.)(facebook|fb)\.com$/,
};

/** Turns what was typed or pasted into the form the app expects. An empty
 * field gives an empty value: the app hides it. */
export function normalizeContact(key: ContactKey, input: string): { value: string } | { error: string } {
  const text = input.trim();
  if (!text) return { value: '' };

  if (key === 'hours') return text.length <= 80 ? { value: text } : { error: 'اختصرها إلى 80 حرف.' };

  if (key === 'email') {
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text) ? { value: text } : { error: 'البريد مو مكتوب صح.' };
  }

  if (key === 'whatsapp' || key === 'phone') {
    let digits = latinDigits(text).replace(/[^\d+]/g, '').replace(/^00/, '+');
    if (/^05\d{8}$/.test(digits)) digits = `+966${digits.slice(1)}`;
    else if (/^9665\d{8}$/.test(digits)) digits = `+${digits}`;
    // Unified numbers (9200…, 800…) can be called but have no country code.
    const callOnly = key === 'phone' && /^(9200\d{5}|800\d{7})$/.test(digits);
    return callOnly || /^\+\d{8,15}$/.test(digits)
      ? { value: digits }
      : { error: 'اكتب الرقم كامل، مثل 0501234567 أو مع مفتاح الدولة.' };
  }

  let handle = text;
  if (/^https?:\/\//i.test(text) || /^[\w.-]+\.com\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(/^https?:/i.test(text) ? text : `https://${text}`);
    } catch {
      return { error: 'الرابط مو واضح.' };
    }
    if (!HOSTS[key]?.test(url.hostname.toLowerCase())) return { error: 'هذا رابط موقع ثاني.' };
    const parts = url.pathname.split('/').filter(Boolean);
    if (key === 'linkedin') handle = parts.slice(0, 2).join('/');
    else if (key === 'snapchat' && parts[0] === 'add') handle = parts[1] ?? '';
    else if (parts.length === 1) handle = parts[0];
    else return { error: 'الصق رابط الحساب نفسه، مو رابط منشور.' };
  }
  handle = handle.replace(/^@/, '');
  if (key === 'linkedin') {
    if (!handle.includes('/')) handle = `company/${handle}`;
    return /^(company|in|school)\/[A-Za-z0-9._%-]{1,100}$/.test(handle) ? { value: handle } : { error: 'اكتب اسم صفحة الشركة أو الصق رابطها.' };
  }
  return /^[A-Za-z0-9._-]{1,100}$/.test(handle) ? { value: handle } : { error: 'اكتب اسم الحساب بالإنجليزي أو الصق رابطه.' };
}

import { cleanCode } from '../lib/twoStep';

/** The 6-digit code from the authenticator app. */
export default function CodeInput({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <div>
      <label htmlFor="two-step-code" className="mb-1 block text-xs font-semibold text-muted-foreground">
        الرمز من تطبيق المصادقة
      </label>
      <input
        id="two-step-code"
        autoFocus
        value={value}
        onChange={(e) => onChange(cleanCode(e.target.value))}
        dir="ltr"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        className="input num text-center font-bold tracking-widest"
      />
    </div>
  );
}

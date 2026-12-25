import { EMOJI_ICONS, emojiIcon, glyphBox, GLYPHS, mixColors, type GlyphName } from '../lib/glyphs';

export function Glyph({ name, size = 20 }: { name: GlyphName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox={glyphBox(name)} fill="currentColor" aria-hidden="true">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

/** The app's tile (src/components/IconTile.tsx): a filled icon on a pale tile of its color. */
export default function IconTile({ emoji, color, size = 40, active }: { emoji: string; color?: string; size?: number; active?: boolean }) {
  const icon = emojiIcon(emoji);
  const base = color && /^#[0-9a-f]{6}$/i.test(color) ? color : (icon?.color ?? '#0151e3');
  return (
    <span
      className={`flex shrink-0 items-center justify-center ${size >= 48 ? 'rounded-[18px]' : 'rounded-[12px]'}`}
      style={{ width: size, height: size, color: active ? '#fff' : base, backgroundColor: active ? base : mixColors(base, '#ffffff', 0.15) }}
    >
      {icon ? <Glyph name={icon.glyph} size={Math.round(size * 0.55)} /> : <span style={{ fontSize: size * 0.45 }}>{emoji}</span>}
    </span>
  );
}

/** Picks one of the app's icons. Saves its emoji, which is what app 1.0.0 shows. */
export function IconPicker({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const current = emojiIcon(value)?.emoji;
  return (
    <div role="radiogroup" aria-label="الأيقونة" className="flex flex-wrap gap-2">
      {EMOJI_ICONS.map((icon) => (
        <button
          key={icon.emoji}
          type="button"
          role="radio"
          aria-checked={current === icon.emoji}
          aria-label={icon.label}
          title={icon.label}
          onClick={() => onChange(icon.emoji)}
          className="rounded-[12px]"
        >
          <IconTile emoji={icon.emoji} size={44} active={current === icon.emoji} />
        </button>
      ))}
    </div>
  );
}

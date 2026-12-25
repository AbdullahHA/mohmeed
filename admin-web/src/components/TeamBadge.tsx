/** «الفريق», drawn as it shows in the app (src/components/TeamBadge.tsx). */
export default function TeamBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-secondary px-2 py-0.5 text-xs font-bold text-primary-ink">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M12 1.5 3.5 5v6.2c0 5.2 3.6 9.6 8.5 11.3 4.9-1.7 8.5-6.1 8.5-11.3V5L12 1.5Zm4.9 7.6-6 7a1 1 0 0 1-1.5.05l-2.6-2.7a1 1 0 1 1 1.45-1.4l1.8 1.9 5.3-6.15a1 1 0 1 1 1.55 1.3Z"
        />
      </svg>
      الفريق
    </span>
  );
}

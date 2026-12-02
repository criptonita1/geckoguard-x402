export function Mark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="#dff25a" />
      <path d="M8 23c1.5-7 5-11 10-11s8.5 4 10 11" fill="none" stroke="#172000" strokeWidth="2.2" />
      <circle cx="13" cy="16" r="1.5" fill="#172000" />
      <circle cx="23" cy="16" r="1.5" fill="#172000" />
      <path d="M14 24h8" stroke="#172000" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

// A tiny prerequisite map: a wrong answer (the cross, top right) traced back
// along the pink path, through the topic it broke, to the circled root cause.
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <g stroke="var(--ink-3)" strokeWidth="1.1" fill="none" strokeLinecap="round">
        <path d="M4 4.5 L7.5 12" />
        <path d="M12 4.5 L7.5 12" />
        <path d="M12 4.5 L16.5 12" />
        <path d="M7.5 12 L12 19.5" />
      </g>
      <path d="M20 4.5 L16.5 12 L12 19.5" stroke="var(--pen)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="4" cy="4.5" r="2.1" fill="var(--ink)" />
      <circle cx="12" cy="4.5" r="2.1" fill="var(--ink)" />
      <circle cx="7.5" cy="12" r="2.1" fill="var(--ink)" />
      <circle cx="16.5" cy="12" r="2.1" fill="var(--pen)" />
      <path d="M18.2 2.7 L21.8 6.3 M21.8 2.7 L18.2 6.3" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="19.5" r="2.4" fill="var(--pen)" />
      <circle cx="12" cy="19.5" r="3.9" fill="none" stroke="var(--pen)" strokeWidth="1.1" />
    </svg>
  )
}

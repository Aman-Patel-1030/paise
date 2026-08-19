/** Inline SVGs keyed by the `icon` slug the catalogue stores. */

const PATHS: Record<string, React.ReactNode> = {
  gift: (
    <>
      <path d="M3 8.5h14V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5Z" />
      <path d="M2 5.5h16v3H2z" />
      <path d="M10 5.5V17" />
      <path d="M10 5.5S8.5 2 6.5 2 4 5.5 10 5.5Zm0 0S11.5 2 13.5 2 16 5.5 10 5.5Z" />
    </>
  ),
  cash: (
    <>
      <rect x="2" y="5" width="16" height="10" rx="1.5" />
      <circle cx="10" cy="10" r="2.5" />
    </>
  ),
  fuel: (
    <>
      <path d="M4 17V4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v13" />
      <path d="M3 17h9" />
      <path d="M11 8h3a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 0 1.5 1.5" />
      <path d="M5.5 6.5h4" />
    </>
  ),
  food: (
    <>
      <path d="M5 2v7a2 2 0 0 0 4 0V2" />
      <path d="M7 9v9" />
      <path d="M14 2c-1.5 1-2 2.5-2 4.5S13 10 14 10v8" />
    </>
  ),
  ticket: (
    <>
      <path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 17 6.5V8a2 2 0 0 0 0 4v1.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 13.5V12a2 2 0 0 0 0-4V6.5Z" />
      <path d="M11 5v10" strokeDasharray="2 2" />
    </>
  ),
  card: (
    <>
      <rect x="2" y="4.5" width="16" height="11" rx="1.5" />
      <path d="M2 8h16" />
      <path d="M5 12h3" />
    </>
  ),
};

export function RewardIcon({ name }: { name: string }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name] ?? PATHS.gift}
    </svg>
  );
}

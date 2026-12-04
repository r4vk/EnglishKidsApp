export type IconName =
  | "spk"
  | "pic"
  | "back"
  | "to"
  | "bubble"
  | "again"
  | "home"
  | "play"
  | "yes"
  | "no"
  | "info"
  | "lock"
  | "wave";

const PATHS: Record<IconName, React.ReactNode> = {
  spk: (
    <>
      <path fill="currentColor" d="M3.5 9h4l5-4v14l-5-4h-4z" />
      <path
        d="M15.5 8.5a5 5 0 0 1 0 7M18.2 6a8.6 8.6 0 0 1 0 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </>
  ),
  pic: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="8.5" cy="9.5" r="2" fill="currentColor" />
      <path d="M4 18l5.5-5.5 3.5 3.5 2.5-2.5L20 18z" fill="currentColor" />
    </>
  ),
  back: (
    <path
      d="M14.5 5.5 8 12l6.5 6.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  to: (
    <path
      d="M8 4l8 8-8 8"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  bubble: (
    <>
      <path d="M4 5h16v10H10l-4 4v-4H4z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M8 9.5h8M8 12h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  again: (
    <>
      <path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M18 3v4.5h-4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  home: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" fill="currentColor" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" fill="currentColor" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" fill="currentColor" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" fill="currentColor" />
    </>
  ),
  play: (
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  ),
  yes: (
    <path
      d="M5 12.5l4.5 4.5L19 7"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  no: (
    <path
      d="M6.5 6.5l11 11M17.5 6.5l-11 11"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
    />
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M12 11v6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="7.5" r="1.5" fill="currentColor" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="12" cy="15.5" r="1.4" fill="currentColor" />
    </>
  ),
  wave: (
    <path d="M2 8c5-6 8 4 13-2s8 4 13-2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
  ),
};

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className} viewBox={name === "wave" ? "0 0 30 12" : "0 0 24 24"} aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

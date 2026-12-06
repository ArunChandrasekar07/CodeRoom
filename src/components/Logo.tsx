export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
        <rect x="1" y="1" width="30" height="30" rx="9" fill="#0d0f14" stroke="#262b38" />
        <path d="M13 11l-5 5 5 5" stroke="#7c8cff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M19 11l5 5-5 5" stroke="#2dd4bf" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight text-white">CodeRoom</span>
    </span>
  );
}

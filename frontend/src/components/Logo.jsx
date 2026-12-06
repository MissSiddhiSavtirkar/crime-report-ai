export const LogoMark = ({ className = "h-9 w-9" }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path d="M24 3 6 9.5v12.8C6 34 13.7 42.6 24 45c10.3-2.4 18-11 18-22.7V9.5L24 3Z" fill="#2563EB" />
    <path d="M24 7.6 10 12.7v9.7c0 9.4 5.9 16.4 14 18.6 8.1-2.2 14-9.2 14-18.6v-9.7L24 7.6Z" fill="#1D4ED8" />
    <path d="M14 25h5l2.5-5 4 10 3-7 1.5 2H34" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Logo = ({ compact = false }) => (
  <div className="flex items-center gap-2.5" data-testid="app-logo">
    <LogoMark />
    {!compact && (
      <div className="leading-tight">
        <div className="font-extrabold text-blue-950 text-lg tracking-tight">CrimeReport<span className="text-blue-600">-AI</span></div>
        <div className="text-[11px] text-slate-500 font-medium hidden sm:block">Your Intelligent Safety Companion</div>
      </div>
    )}
  </div>
);

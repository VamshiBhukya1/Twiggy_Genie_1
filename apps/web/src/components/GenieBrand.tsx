interface GenieBrandProps {
  compact?: boolean;
  homeHref?: string;
}

export function GenieBrand({ compact = false, homeHref = "#home" }: GenieBrandProps) {
  return (
    <a
      aria-label="Twiggy Genie home"
      className={`brand${compact ? " brand-compact" : ""}`}
      href={homeHref}
    >
      <span aria-hidden="true" className="brand-mark">
        <svg fill="none" viewBox="0 0 40 40">
          <path d="M20 4v4" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          <circle cx="20" cy="3" r="2" fill="currentColor" />
          <rect width="25" height="23" x="7.5" y="11" fill="currentColor" rx="8" />
          <path
            d="M5 19H2m36 0h-3M12 30v3m16-3v3"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="2"
          />
          <circle cx="15.5" cy="21" r="1.7" fill="#fff" />
          <circle cx="24.5" cy="21" r="1.7" fill="#fff" />
          <path d="M16 26c2.3 2 5.7 2 8 0" stroke="#fff" strokeLinecap="round" strokeWidth="1.7" />
        </svg>
      </span>
      <span className="brand-name">
        Twiggy <span>Genie</span>
      </span>
    </a>
  );
}

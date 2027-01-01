interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
}

export function BrandMark({ size = 'md', animated = false }: BrandMarkProps) {
  const dim =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-14 w-14' : 'h-8 w-8';
  const innerIcon =
    size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-7 w-7' : 'h-[18px] w-[18px]';
  const stroke = size === 'sm' ? 2.2 : 2.1;

  if (size === 'lg' || animated) {
    return (
      <span className={`relative inline-flex shrink-0 items-center justify-center ${dim}`} aria-hidden="true">
        <span
          className="sir-logo-mark sir-spin-slow absolute -inset-1 rounded-2xl opacity-55 blur-md"
          aria-hidden="true"
        />
        <span
          className={`sir-logo-mark sir-float relative inline-flex items-center justify-center rounded-2xl text-[#0D0E12] shadow-lg ${dim}`}
        >
          <svg viewBox="0 0 24 24" fill="none" className={innerIcon}>
            <path
              d="M12 3.5c.8 4.6 3.9 7.7 8.5 8.5-4.6.8-7.7 3.9-8.5 8.5-.8-4.6-3.9-7.7-8.5-8.5 4.6-.8 7.7-3.9 8.5-8.5Z"
              fill="currentColor"
            />
          </svg>
        </span>
      </span>
    );
  }

  return (
    <span
      className={`sir-logo-mark inline-flex shrink-0 items-center justify-center rounded-xl text-[#0D0E12] shadow-sm ${dim}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className={innerIcon}>
        <path
          d="M12 4.5v15M5.5 12h13"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <circle cx="12" cy="12" r="2.1" fill="currentColor" />
      </svg>
    </span>
  );
}

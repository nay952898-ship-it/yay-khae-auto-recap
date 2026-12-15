export function BrandMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#18181C" />
      <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="9.25" stroke="#2C2C35" strokeWidth="1.5" />
      <path
        d="M18 6L28 11.8V24.2L18 30L8 24.2V11.8L18 6Z"
        stroke="#FF5722"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 18H14.8L16.4 13.5L19.4 22.5L21.2 18H23.5"
        stroke="#FACC15"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

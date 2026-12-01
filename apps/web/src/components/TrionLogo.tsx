import React from "react";

interface TrionLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  className?: string;
}

/**
 * Dedicated TRION brand logo component.
 * Replace the inner SVG or swap for an <img src="/logo.svg" /> when final brand vector assets arrive.
 */
export function TrionLogo({ size = "md", showTagline = false, className = "" }: TrionLogoProps) {
  const iconSize = size === "lg" ? 56 : size === "sm" ? 28 : 38;
  const titleClass =
    size === "lg"
      ? "text-3xl tracking-[0.28em]"
      : size === "sm"
      ? "text-base tracking-[0.2em]"
      : "text-xl tracking-[0.24em]";

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        className="relative flex items-center justify-center rounded-2xl border border-trion-silver/30 bg-trion-deep/70 shadow-glow backdrop-blur-md"
        style={{ width: iconSize, height: iconSize }}
      >
        <svg
          viewBox="0 0 64 64"
          className="h-3/4 w-3/4"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path d="M32 7L53 19V45L32 57L11 45V19L32 7Z" stroke="#B9C0CE" strokeWidth="2" />
          <path d="M18 22H46M32 22V48" stroke="#F4F5F7" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="21" cy="36" r="3.4" fill="#B9C0CE" />
          <circle cx="43" cy="36" r="3.4" fill="#F4F5F7" />
        </svg>
      </div>
      <div className="flex flex-col">
        <span className={`font-semibold text-trion-pearl ${titleClass}`}>TRION</span>
        {showTagline && (
          <span className="text-[10px] font-medium uppercase tracking-[0.32em] text-trion-silver/80">
            Two Friends. One You.
          </span>
        )}
      </div>
    </div>
  );
}

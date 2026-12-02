"use client";

import React, { useEffect } from "react";
import { TrionLogo } from "./TrionLogo";

export function SplashScreen({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 2600);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-trion-midnight px-6 text-trion-pearl">
      {/* Soft Silver Ambient Aura */}
      <div className="pointer-events-none absolute h-[440px] w-[440px] rounded-full bg-trion-silver/15 blur-[130px]" />

      <div className="relative z-10 flex flex-col items-center gap-6 animate-fade-in">
        <TrionLogo size="lg" showTagline />

        <div className="relative h-[300px] w-[300px] overflow-hidden rounded-3xl border border-trion-silver/25 bg-trion-midnight shadow-glow sm:h-[360px] sm:w-[360px]">
          <img
            src="/avatars/splash-duo.jpg"
            alt="TRION Companions"
            className="h-full w-full object-cover object-top transition-transform duration-1000 scale-[1.02]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-trion-midnight via-transparent to-trion-midnight/20" />
        </div>

        <div className="flex items-center gap-2 text-xs tracking-[0.22em] text-trion-silver/80 uppercase">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-trion-silver" />
          <span>TRION — TWO FRIENDS. ONE YOU.</span>
        </div>

        <button
          type="button"
          onClick={onDone}
          className="text-xs text-trion-silver/60 underline-offset-4 hover:text-trion-pearl hover:underline"
        >
          Skip
        </button>
      </div>
    </div>
  );
}

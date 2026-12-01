"use client";

import React, { useEffect } from "react";
import dynamic from "next/dynamic";
import { TrionLogo } from "./TrionLogo";
import { FALLBACK_SCENES } from "@/lib/api";
import type { CharacterProfile } from "@/lib/types";

const Stage3D = dynamic(() => import("./Stage3D").then((m) => m.Stage3D), {
  ssr: false,
  loading: () => <div className="h-full w-full rounded-3xl bg-trion-deep/40 animate-pulse" />,
});

const SPLASH_CHARS: CharacterProfile[] = [
  {
    id: "splash-1",
    slot: 1,
    gender: "male",
    custom_name: null,
    is_named: false,
    model_asset_url: "/models/trion-male-rig",
    personality: {
      archetype: "calm",
      warmth: 0.7,
      humor: 0.7,
      logic: 0.9,
      curiosity: 0.7,
      assertiveness: 0.6,
      traits: [],
    },
    voice: { provider: "mock", voice_id: "onyx", speech_rate: 1, pitch: 0.95, pause_ms: 200 },
    appearance: {
      outfit_code: "navy_tailored",
      primary_color: "#252C40",
      accent_color: "#B9C0CE",
      hairstyle: "textured_side",
      accessory: null,
    },
  },
  {
    id: "splash-2",
    slot: 2,
    gender: "female",
    custom_name: null,
    is_named: false,
    model_asset_url: "/models/trion-female-rig",
    personality: {
      archetype: "warm",
      warmth: 0.9,
      humor: 0.8,
      logic: 0.7,
      curiosity: 0.9,
      assertiveness: 0.6,
      traits: [],
    },
    voice: { provider: "mock", voice_id: "nova", speech_rate: 1, pitch: 1.05, pause_ms: 200 },
    appearance: {
      outfit_code: "pearl_jacket_female",
      primary_color: "#2E3752",
      accent_color: "#F4F5F7",
      hairstyle: "soft_waves",
      accessory: null,
    },
  },
];

export function SplashScreen({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 2400);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-trion-midnight px-6 text-trion-pearl">
      {/* Soft Silver Ambient Aura */}
      <div className="pointer-events-none absolute h-[420px] w-[420px] rounded-full bg-trion-silver/10 blur-[120px]" />

      <div className="relative z-10 flex flex-col items-center gap-6 animate-fade-in">
        <TrionLogo size="lg" showTagline />

        <div className="h-[290px] w-[340px] sm:h-[340px] sm:w-[440px]">
          <Stage3D
            characters={SPLASH_CHARS}
            scene={FALLBACK_SCENES[1]}
            runtimeByCharId={{}}
            posture="stand"
            poseMode="splash"
            statusLabels={{ listening: "", speaking: "", earsCovered: "" }}
          />
        </div>

        <div className="flex items-center gap-2 text-xs tracking-[0.22em] text-trion-silver/70 uppercase">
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

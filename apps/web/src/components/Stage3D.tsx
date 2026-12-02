"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Lock, Volume2, VolumeX } from "lucide-react";
import * as THREE from "three";

import { animationManager } from "@/lib/animationStateManager";
import type {
  AnimationCue,
  CharacterProfile,
  EnvironmentScene,
  VisemeFrame,
} from "@/lib/types";

interface CharacterRuntimeState {
  cue: AnimationCue;
  isSpeaking: boolean;
  isExcludedInPrivate: boolean;
  isAllowedInPrivate: boolean;
  visemes: VisemeFrame[];
  speechStartedAt: number;
}

interface Stage3DProps {
  characters: CharacterProfile[];
  scene: EnvironmentScene;
  runtimeByCharId: Record<string, CharacterRuntimeState>;
  posture: "stand" | "sit" | "walk";
  poseMode?: "splash" | "chat";
  lowPower3d?: boolean;
  statusLabels: {
    listening: string;
    speaking: string;
    earsCovered: string;
  };
}

function detectWebGLSupport(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

function resolveAvatarImage(character: CharacterProfile, season: EnvironmentScene["season"]): string {
  const gender = character.gender === "male" ? "male" : "female";
  const outfit = character.appearance?.outfit_code || "";
  if (outfit.includes("spring")) return `/avatars/${gender}-spring.jpg`;
  if (outfit.includes("summer")) return `/avatars/${gender}-summer.jpg`;
  if (outfit.includes("autumn") || outfit === "silver_knit_male") return `/avatars/${gender}-autumn.jpg`;
  if (outfit.includes("winter")) return `/avatars/${gender}-winter.jpg`;
  if (outfit === "navy_tailored" || outfit === "pearl_jacket_female") {
    return `/avatars/${gender}-default.jpg`;
  }
  return `/avatars/${gender}-${season === "spring" || season === "summer" || season === "autumn" || season === "winter" ? season : "default"}.jpg`;
}

function SeasonalParticles({
  particleType,
  lowPower,
}: {
  particleType: string;
  lowPower: boolean;
}) {
  const count = lowPower ? 30 : 100;
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, color, speed, driftDown } = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      arr[i * 3] = (Math.random() - 0.5) * 11;
      arr[i * 3 + 1] = Math.random() * 6 - 1;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 5 - 1;
    }
    const map: Record<string, { color: string; speed: number; driftDown: boolean }> = {
      blossom_petals: { color: "#f9c5d5", speed: 0.35, driftDown: true },
      fireflies: { color: "#e5ff99", speed: 0.25, driftDown: false },
      sun_motes: { color: "#fff1c1", speed: 0.18, driftDown: false },
      starlight: { color: "#d7e3ff", speed: 0.08, driftDown: false },
      autumn_leaves: { color: "#e8925b", speed: 0.45, driftDown: true },
      mist_embers: { color: "#d7b4f3", speed: 0.22, driftDown: false },
      snowfall: { color: "#ffffff", speed: 0.52, driftDown: true },
      aurora_snow: { color: "#9ee8ff", speed: 0.42, driftDown: true },
    };
    const cfg = map[particleType] || { color: "#B9C0CE", speed: 0.25, driftDown: false };
    return { positions: arr, ...cfg };
  }, [count, particleType]);

  useFrame(({ clock }, delta) => {
    if (!pointsRef.current) return;
    const pos = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
    const t = clock.getElapsedTime();
    for (let i = 0; i < count; i += 1) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      if (driftDown) {
        y -= delta * speed;
        x += Math.sin(t + i) * delta * 0.16;
        if (y < -2.2) y = 3.8;
      } else {
        y += Math.sin(t * 1.3 + i) * delta * speed * 0.45;
        x += Math.cos(t * 0.9 + i) * delta * 0.09;
      }
      pos.setXY(i, x, y);
    }
    pos.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={particleType === "starlight" ? 0.045 : 0.065}
        color={color}
        transparent
        opacity={0.78}
        sizeAttenuation
      />
    </points>
  );
}

function StudioCompanionCard({
  character,
  runtime,
  scene,
  posture,
  statusLabels,
}: {
  character: CharacterProfile;
  runtime: CharacterRuntimeState;
  scene: EnvironmentScene;
  posture: "stand" | "sit" | "walk";
  statusLabels: Stage3DProps["statusLabels"];
}) {
  const isMale = character.gender === "male";
  const displayName = character.custom_name || (isMale ? "Amir" : "Aliya");
  const imgSrc = resolveAvatarImage(character, scene.season);

  const [mouthLevel, setMouthLevel] = useState(0);

  useEffect(() => {
    if (!runtime.isSpeaking) {
      setMouthLevel(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const elapsed = performance.now() - runtime.speechStartedAt;
      const w = animationManager.sampleVisemeWeight(runtime.visemes, elapsed);
      const pulse = Math.max(w, 0.25 + Math.abs(Math.sin(elapsed / 85)) * 0.65);
      setMouthLevel(pulse);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runtime.isSpeaking, runtime.speechStartedAt, runtime.visemes]);

  const statusText = runtime.isExcludedInPrivate
    ? statusLabels.earsCovered
    : runtime.isSpeaking
    ? statusLabels.speaking
    : statusLabels.listening;

  const postureClass =
    posture === "sit"
      ? "translate-y-4 scale-[0.95]"
      : posture === "walk"
      ? "animate-[bounce_2.2s_ease-in-out_infinite]"
      : "";

  const motionClass = runtime.isExcludedInPrivate
    ? "scale-[0.88] opacity-35 grayscale-[45%] -translate-y-1"
    : runtime.isAllowedInPrivate
    ? "scale-[1.04] z-20"
    : runtime.isSpeaking
    ? "scale-[1.03] -translate-y-1 z-10"
    : runtime.cue === "curious_tilt"
    ? isMale
      ? "rotate-[1.2deg]"
      : "-rotate-[1.2deg]"
    : runtime.cue === "laugh"
    ? "-translate-y-1.5 scale-[1.02]"
    : "";

  return (
    <div
      className={`relative flex h-full w-1/2 max-w-[265px] flex-col items-center justify-end transition-all duration-500 ${motionClass} ${postureClass}`}
    >
      {/* Top Status Pill */}
      <div
        className={`mb-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-md transition-all ${
          runtime.isSpeaking
            ? "border-trion-pearl/80 bg-trion-deep/95 text-trion-pearl shadow-glow"
            : runtime.isExcludedInPrivate
            ? "border-amber-400/50 bg-trion-midnight/90 text-amber-200"
            : runtime.isAllowedInPrivate
            ? "border-emerald-400/50 bg-emerald-950/75 text-emerald-100"
            : "border-trion-silver/30 bg-trion-midnight/80 text-trion-silver"
        }`}
      >
        {runtime.isExcludedInPrivate ? (
          <VolumeX className="h-3 w-3 text-amber-300" />
        ) : runtime.isSpeaking ? (
          <Volume2 className="h-3 w-3 animate-pulse text-trion-pearl" />
        ) : runtime.isAllowedInPrivate ? (
          <Lock className="h-3 w-3 text-emerald-300" />
        ) : null}
        <span className="font-semibold text-trion-pearl">{displayName}</span>
        <span className="opacity-45">•</span>
        <span className="truncate max-w-[110px]">{statusText}</span>
      </div>

      {/* Studio Portrait Frame */}
      <div
        className={`relative aspect-[3/4] w-full overflow-hidden rounded-3xl border transition-all duration-500 ${
          runtime.isSpeaking
            ? "border-trion-pearl/75 shadow-[0_0_38px_-6px_rgba(244,245,247,0.45)]"
            : runtime.isAllowedInPrivate
            ? "border-emerald-400/60 shadow-[0_0_32px_-8px_rgba(52,211,153,0.45)]"
            : "border-trion-silver/25 shadow-2xl"
        }`}
        style={{ backgroundColor: "#111522" }}
      >
        <img
          src={imgSrc}
          alt={displayName}
          className="h-full w-full object-cover object-top select-none"
          draggable={false}
        />

        {/* Ambient Seasonal Rim Tint */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20 mix-blend-soft-light"
          style={{
            background: `radial-gradient(circle at 50% 15%, ${scene.ambient_light_hex}, transparent 70%)`,
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-trion-midnight/85 via-transparent to-transparent" />

        {/* Live Lip-Sync Voice Visualizer Bar when Speaking */}
        {runtime.isSpeaking && (
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-center gap-1 rounded-2xl border border-trion-pearl/25 bg-trion-midnight/80 px-3 py-1.5 backdrop-blur-md">
            {[0.6, 1.0, 0.8, 0.95, 0.7].map((mult, idx) => (
              <span
                key={idx}
                className="w-1 rounded-full bg-trion-pearl transition-all duration-75"
                style={{
                  height: `${Math.max(4, Math.round(6 + mouthLevel * 16 * mult))}px`,
                }}
              />
            ))}
            <span className="ml-2 text-[10px] font-medium tracking-wider text-trion-pearl/90 uppercase">
              {isMale ? "28y Male Voice" : "25y Female Voice"}
            </span>
          </div>
        )}

        {/* Private Mode Excluded Overlay */}
        {runtime.isExcludedInPrivate && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-trion-midnight/55 backdrop-blur-[2px]">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-trion-midnight/90 text-amber-200">
              <VolumeX className="h-5 w-5" />
            </div>
            <span className="mt-2 rounded-full bg-trion-midnight/90 px-3 py-1 text-[10px] font-semibold text-amber-200">
              {statusLabels.earsCovered}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function Stage3D({
  characters,
  scene,
  runtimeByCharId,
  posture,
  lowPower3d = false,
  statusLabels,
}: Stage3DProps) {
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    setWebglReady(detectWebGLSupport());
  }, []);

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-3xl border border-trion-silver/20"
      style={{
        background: `linear-gradient(180deg, ${scene.sky_top_hex} 0%, ${scene.sky_bottom_hex} 58%, #111522 100%)`,
      }}
    >
      {/* Background 3D WebGL Atmosphere + Seasonal Particles */}
      {webglReady && !lowPower3d && (
        <div className="pointer-events-none absolute inset-0">
          <Canvas dpr={[1, 1.5]} camera={{ position: [0, 1.2, 4.2], fov: 42 }}>
            <ambientLight
              intensity={scene.time_of_day === "night" ? 0.55 : 0.9}
              color={scene.ambient_light_hex}
            />
            <pointLight position={[0, 2.8, 1.5]} intensity={1.4} color={scene.ambient_light_hex} />
            <SeasonalParticles particleType={scene.particle_type} lowPower={lowPower3d} />
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.5, 0]}>
              <circleGeometry args={[3.8, 48]} />
              <meshStandardMaterial
                color="#111522"
                roughness={0.35}
                metalness={0.5}
                transparent
                opacity={0.68}
              />
            </mesh>
          </Canvas>
        </div>
      )}

      {/* Foreground Interactive Dual-Companion Studio Portraits */}
      <div className="pointer-events-none relative z-10 flex h-full w-full items-end justify-center gap-3 px-3 pb-14 pt-3 sm:gap-6 sm:px-6">
        {characters.map((ch) => (
          <StudioCompanionCard
            key={ch.id}
            character={ch}
            runtime={
              runtimeByCharId[ch.id] || {
                cue: "idle_listen",
                isSpeaking: false,
                isExcludedInPrivate: false,
                isAllowedInPrivate: false,
                visemes: [],
                speechStartedAt: 0,
              }
            }
            scene={scene}
            posture={posture}
            statusLabels={statusLabels}
          />
        ))}
      </div>
    </div>
  );
}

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
  const count = lowPower ? 30 : 110;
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

function StudioCompanionActor({
  character,
  runtime,
  partnerSpeaking,
  scene,
  posture,
  pointerOffset,
  statusLabels,
}: {
  character: CharacterProfile;
  runtime: CharacterRuntimeState;
  partnerSpeaking: boolean;
  scene: EnvironmentScene;
  posture: "stand" | "sit" | "walk";
  pointerOffset: { x: number; y: number };
  statusLabels: Stage3DProps["statusLabels"];
}) {
  const isMale = character.gender === "male";
  const displayName = character.custom_name || (isMale ? "Amir" : "Aliya");
  const imgSrc = resolveAvatarImage(character, scene.season);

  const actorRef = useRef<HTMLDivElement>(null);
  const [mouthLevel, setMouthLevel] = useState(0);

  // Continuous 60fps procedural life: breathing, weight shift, walk stride, speaking emphasis, partner gaze
  useEffect(() => {
    let raf = 0;
    const phaseOffset = isMale ? 0 : 1.7;

    const animate = () => {
      const now = performance.now();
      const t = now / 1000 + phaseOffset;

      let tx = 0;
      let ty = 0;
      let rotX = pointerOffset.y * -4;
      let rotY = (isMale ? 4 : -4) + pointerOffset.x * 7;
      let rotZ = 0;
      let scale = 1;
      let scaleY = 1 + Math.sin(t * 1.7) * 0.008; // subtle continuous chest breathing

      // Posture physics
      if (posture === "sit") {
        ty += 26;
        scale *= 0.93;
        rotX += 5;
        tx += Math.sin(t * 0.8) * 3;
      } else if (posture === "walk") {
        tx += Math.sin(t * 1.35) * 18;
        ty += -Math.abs(Math.sin(t * 3.8)) * 11;
        rotZ += Math.sin(t * 3.8) * 2.4;
        rotY += Math.cos(t * 1.35) * 9;
      } else {
        // Alive standing sway
        tx += Math.sin(t * 0.75) * 5;
        ty += Math.sin(t * 1.65) * 3;
        rotZ += Math.sin(t * 0.65) * 1.1;
        rotY += Math.sin(t * 0.55) * 3.5;
      }

      // Speech syllable motion & visemes
      let liveMouth = 0;
      if (runtime.isSpeaking) {
        const elapsed = now - runtime.speechStartedAt;
        const w = animationManager.sampleVisemeWeight(runtime.visemes, elapsed);
        liveMouth = Math.max(w, 0.25 + Math.abs(Math.sin(elapsed / 85)) * 0.68);
        scale *= 1.03 + liveMouth * 0.012;
        ty += -4 - liveMouth * 4;
        rotX += Math.sin(elapsed / 140) * 2.2;
        rotY = pointerOffset.x * 5; // face user directly when talking
      } else if (partnerSpeaking && !runtime.isExcludedInPrivate) {
        // Turn toward partner and nod attentively
        rotY = isMale ? 14 : -14;
        rotX += Math.sin(t * 3.2) * 2.6;
      }

      // Emotion & Private Mode reactions
      if (runtime.isExcludedInPrivate) {
        rotY = isMale ? -28 : 28;
        scale *= 0.85;
        ty += 12;
        tx += isMale ? -14 : 14;
      } else if (runtime.isAllowedInPrivate) {
        scale *= 1.06;
        rotY = pointerOffset.x * 4;
      } else if (runtime.cue === "curious_tilt") {
        rotZ += isMale ? 3.5 : -3.5;
        rotX -= 2;
      } else if (runtime.cue === "laugh") {
        ty += Math.sin(t * 11) * 4 - 4;
        rotZ += Math.sin(t * 7) * 2;
      } else if (runtime.cue === "wave_goodbye") {
        rotZ += Math.sin(t * 5) * 3;
      }

      if (actorRef.current) {
        actorRef.current.style.transform = `perspective(900px) translate3d(${tx.toFixed(
          2
        )}px, ${ty.toFixed(2)}px, 0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(
          2
        )}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${scale.toFixed(4)}, ${(scale * scaleY).toFixed(
          4
        )})`;
      }

      if (runtime.isSpeaking) {
        setMouthLevel(liveMouth);
      } else {
        setMouthLevel(0);
      }

      raf = requestAnimationFrame(animate);
    };

    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, [
    isMale,
    posture,
    pointerOffset.x,
    pointerOffset.y,
    partnerSpeaking,
    runtime.cue,
    runtime.isAllowedInPrivate,
    runtime.isExcludedInPrivate,
    runtime.isSpeaking,
    runtime.speechStartedAt,
    runtime.visemes,
  ]);

  const statusText = runtime.isExcludedInPrivate
    ? statusLabels.earsCovered
    : runtime.isSpeaking
    ? statusLabels.speaking
    : statusLabels.listening;

  return (
    <div className="relative flex h-full w-1/2 max-w-[275px] flex-col items-center justify-end">
      {/* Top Status Pill */}
      <div
        className={`relative z-20 mb-1.5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-md transition-all ${
          runtime.isSpeaking
            ? "border-trion-pearl/85 bg-trion-deep/95 text-trion-pearl shadow-glow"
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
        <span className="max-w-[115px] truncate">{statusText}</span>
      </div>

      {/* Articulated 3D-Transformed Studio Actor (feathered blend, no stiff box) */}
      <div
        ref={actorRef}
        className={`relative aspect-[3/4] w-full will-change-transform transition-opacity duration-500 ${
          runtime.isExcludedInPrivate ? "opacity-35 grayscale-[45%]" : "opacity-100"
        }`}
      >
        {/* Speaking / Private Halo behind character */}
        {(runtime.isSpeaking || runtime.isAllowedInPrivate) && (
          <div
            className="pointer-events-none absolute -inset-3 rounded-full blur-2xl transition-opacity"
            style={{
              background: runtime.isAllowedInPrivate
                ? "radial-gradient(circle, rgba(52,211,153,0.35), transparent 70%)"
                : "radial-gradient(circle, rgba(244,245,247,0.28), transparent 70%)",
            }}
          />
        )}

        <div
          className="relative h-full w-full overflow-hidden rounded-[2rem]"
          style={{
            WebkitMaskImage:
              "radial-gradient(ellipse 84% 92% at 50% 45%, #000 62%, transparent 100%)",
            maskImage:
              "radial-gradient(ellipse 84% 92% at 50% 45%, #000 62%, transparent 100%)",
          }}
        >
          <img
            src={imgSrc}
            alt={displayName}
            className="h-full w-full object-cover object-top select-none"
            draggable={false}
          />

          {/* Ambient Seasonal Rim Tint */}
          <div
            className="pointer-events-none absolute inset-0 opacity-25 mix-blend-soft-light"
            style={{
              background: `radial-gradient(circle at 50% 15%, ${scene.ambient_light_hex}, transparent 72%)`,
            }}
          />
        </div>

        {/* Live Lip-Sync Voice Visualizer Bar when Speaking */}
        {runtime.isSpeaking && (
          <div className="absolute bottom-3 left-4 right-4 flex items-center justify-center gap-1 rounded-2xl border border-trion-pearl/30 bg-trion-midnight/85 px-3 py-1.5 backdrop-blur-md">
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
              {isMale ? "28y Male" : "25y Female"}
            </span>
          </div>
        )}

        {/* Private Mode Excluded Overlay */}
        {runtime.isExcludedInPrivate && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/60 bg-trion-midnight/90 text-amber-200 shadow-lg">
              <VolumeX className="h-5 w-5" />
            </div>
            <span className="mt-2 rounded-full border border-amber-400/30 bg-trion-midnight/90 px-3 py-1 text-[10px] font-semibold text-amber-200">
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
  const [pointerOffset, setPointerOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setWebglReady(detectWebGLSupport());
  }, []);

  const anySpeakingId = useMemo(
    () => characters.find((c) => runtimeByCharId[c.id]?.isSpeaking)?.id || null,
    [characters, runtimeByCharId]
  );

  return (
    <div
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
        const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
        setPointerOffset({ x: nx, y: ny });
      }}
      onMouseLeave={() => setPointerOffset({ x: 0, y: 0 })}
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

      {/* Foreground Articulated Dual-Companion Actors */}
      <div className="pointer-events-none relative z-10 flex h-full w-full items-end justify-center gap-2 px-3 pb-14 pt-3 sm:gap-6 sm:px-6">
        {characters.map((ch) => {
          const rt = runtimeByCharId[ch.id] || {
            cue: "idle_listen" as AnimationCue,
            isSpeaking: false,
            isExcludedInPrivate: false,
            isAllowedInPrivate: false,
            visemes: [],
            speechStartedAt: 0,
          };
          return (
            <StudioCompanionActor
              key={ch.id}
              character={ch}
              runtime={rt}
              partnerSpeaking={Boolean(anySpeakingId && anySpeakingId !== ch.id)}
              scene={scene}
              posture={posture}
              pointerOffset={pointerOffset}
              statusLabels={statusLabels}
            />
          );
        })}
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Lock, Volume2, VolumeX } from "lucide-react";
import * as THREE from "three";

import { Articulated3DHumanoid } from "./Humanoid3DRig";
import { animationManager } from "@/lib/animationStateManager";
import type {
  AnimationCue,
  CharacterProfile,
  EmotionState,
  EnvironmentScene,
  GazeTarget,
  StageViewMode,
  VisemeFrame,
} from "@/lib/types";

export interface CharacterRuntimeState {
  cue: AnimationCue;
  emotion?: EmotionState | string;
  gazeTarget?: GazeTarget;
  isSpeaking: boolean;
  isExcludedInPrivate: boolean;
  isAllowedInPrivate: boolean;
  visemes: VisemeFrame[];
  speechStartedAt: number;
  targetPos?: [number, number];
  isSeated?: boolean;
}

interface Stage3DProps {
  characters: CharacterProfile[];
  scene: EnvironmentScene;
  runtimeByCharId: Record<string, CharacterRuntimeState>;
  posture: "stand" | "sit" | "walk";
  stageViewMode?: StageViewMode;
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
      arr[i * 3 + 1] = Math.random() * 5.5 - 0.2;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 6 - 1;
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
        if (y < 0) y = 4.5;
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

/** 3D Studio Bench so characters can walk over and sit naturally */
function StudioBench() {
  return (
    <group position={[0, 0, -0.68]}>
      {/* Seat Cushion */}
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.1, 0.09, 0.52]} />
        <meshStandardMaterial color="#252C40" roughness={0.6} />
      </mesh>
      {/* Backrest */}
      <mesh position={[0, 0.72, -0.22]} castShadow receiveShadow>
        <boxGeometry args={[2.1, 0.52, 0.08]} />
        <meshStandardMaterial color="#1d2336" roughness={0.65} />
      </mesh>
      {/* Legs */}
      {[-0.92, 0.92].map((lx) =>
        [-0.2, 0.2].map((lz) => (
          <mesh key={`${lx}-${lz}`} position={[lx, 0.2, lz]}>
            <cylinderGeometry args={[0.028, 0.022, 0.4, 12]} />
            <meshStandardMaterial color="#B9C0CE" metalness={0.7} roughness={0.25} />
          </mesh>
        ))
      )}
    </group>
  );
}

function Rig3DScene({
  characters,
  scene,
  runtimeByCharId,
  posture,
  pointerOffset,
  lowPower3d,
  statusLabels,
}: {
  characters: CharacterProfile[];
  scene: EnvironmentScene;
  runtimeByCharId: Record<string, CharacterRuntimeState>;
  posture: "stand" | "sit" | "walk";
  pointerOffset: { x: number; y: number };
  lowPower3d: boolean;
  statusLabels: Stage3DProps["statusLabels"];
}) {
  const malePosRef = useRef(new THREE.Vector2(-0.75, 0.05));
  const femalePosRef = useRef(new THREE.Vector2(0.75, 0.05));
  const [walkWaypointTick, setWalkWaypointTick] = useState(0);

  useEffect(() => {
    if (posture !== "walk") return;
    const id = setInterval(() => {
      setWalkWaypointTick((n) => n + 1);
    }, 2200);
    return () => clearInterval(id);
  }, [posture]);

  const anySpeakingId = useMemo(
    () => characters.find((c) => runtimeByCharId[c.id]?.isSpeaking)?.id || null,
    [characters, runtimeByCharId]
  );

  return (
    <>
      <ambientLight
        intensity={scene.time_of_day === "night" ? 0.6 : 0.95}
        color={scene.ambient_light_hex}
      />
      <directionalLight
        position={[3, 5, 4]}
        intensity={scene.time_of_day === "night" ? 0.95 : 1.5}
        color={scene.ambient_light_hex}
        castShadow
      />
      <pointLight position={[0, 2.8, -2]} intensity={1.3} color="#B9C0CE" />

      <SeasonalParticles particleType={scene.particle_type} lowPower={lowPower3d} />
      <StudioBench />

      {/* Studio Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[3.6, 56]} />
        <meshStandardMaterial
          color="#111522"
          roughness={0.35}
          metalness={0.45}
          transparent
          opacity={0.78}
        />
      </mesh>
      <ContactShadows position={[0, 0.005, 0]} opacity={0.48} scale={7.5} blur={2.1} far={3} />

      {characters.map((ch) => {
        const isMale = ch.gender === "male";
        const rt = runtimeByCharId[ch.id] || {
          cue: "breathe_calm" as AnimationCue,
          emotion: "calm",
          gazeTarget: "user" as GazeTarget,
          isSpeaking: false,
          isExcludedInPrivate: false,
          isAllowedInPrivate: false,
          visemes: [],
          speechStartedAt: 0,
        };

        const isSeated = posture === "sit" || Boolean(rt.isSeated);
        let targetPos: [number, number] = isMale ? [-0.72, 0.08] : [0.72, 0.08];
        if (isSeated) {
          targetPos = [isMale ? -0.55 : 0.55, -0.58];
        } else if (posture === "walk") {
          const offset = (walkWaypointTick % 3) - 1;
          targetPos = [
            (isMale ? -0.95 : 0.95) + offset * 0.35,
            isMale ? 0.25 - offset * 0.25 : -0.15 + offset * 0.25,
          ];
        } else if (rt.targetPos) {
          targetPos = rt.targetPos;
        }

        const label = rt.isExcludedInPrivate
          ? statusLabels.earsCovered
          : rt.isSpeaking
          ? statusLabels.speaking
          : statusLabels.listening;

        return (
          <Articulated3DHumanoid
            key={ch.id}
            character={ch}
            ownPosRef={isMale ? malePosRef : femalePosRef}
            partnerPosRef={isMale ? femalePosRef : malePosRef}
            runtime={{
              cue: rt.cue,
              emotion: rt.emotion || "calm",
              gazeTarget: rt.gazeTarget || "user",
              isSpeaking: rt.isSpeaking,
              isExcludedInPrivate: rt.isExcludedInPrivate,
              isAllowedInPrivate: rt.isAllowedInPrivate,
              visemes: rt.visemes,
              speechStartedAt: rt.speechStartedAt,
              targetPos,
              isSeated,
            }}
            isPartnerSpeaking={Boolean(anySpeakingId && anySpeakingId !== ch.id)}
            pointerOffset={pointerOffset}
            statusLabel={label}
          />
        );
      })}

      <OrbitControls
        enablePan={false}
        target={[0, 1.05, -0.1]}
        minDistance={2.5}
        maxDistance={5.8}
        minPolarAngle={Math.PI / 3.4}
        maxPolarAngle={Math.PI / 2.04}
      />
    </>
  );
}

function StudioPortraitActor({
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
  const displayName = character.custom_name || (isMale ? "Doniyor" : "Laylo");
  const imgSrc = resolveAvatarImage(character, scene.season);

  const actorRef = useRef<HTMLDivElement>(null);
  const [mouthLevel, setMouthLevel] = useState(0);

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
      const scaleY = 1 + Math.sin(t * 1.7) * 0.008;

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
        tx += Math.sin(t * 0.75) * 5;
        ty += Math.sin(t * 1.65) * 3;
        rotZ += Math.sin(t * 0.65) * 1.1;
        rotY += Math.sin(t * 0.55) * 3.5;
      }

      let liveMouth = 0;
      if (runtime.isSpeaking) {
        const elapsed = now - runtime.speechStartedAt;
        const w = animationManager.sampleVisemeWeight(runtime.visemes, elapsed);
        liveMouth = Math.max(w, 0.25 + Math.abs(Math.sin(elapsed / 85)) * 0.68);
        scale *= 1.03 + liveMouth * 0.012;
        ty += -4 - liveMouth * 4;
        rotX += Math.sin(elapsed / 140) * 2.2;
        rotY = pointerOffset.x * 5;
      } else if (partnerSpeaking && !runtime.isExcludedInPrivate) {
        rotY = isMale ? 14 : -14;
        rotX += Math.sin(t * 3.2) * 2.6;
      }

      if (runtime.isExcludedInPrivate) {
        rotY = isMale ? -28 : 28;
        scale *= 0.85;
        ty += 12;
        tx += isMale ? -14 : 14;
      } else if (runtime.isAllowedInPrivate) {
        scale *= 1.06;
        rotY = pointerOffset.x * 4;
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

      setMouthLevel(runtime.isSpeaking ? liveMouth : 0);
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

      <div
        ref={actorRef}
        className={`relative aspect-[3/4] w-full will-change-transform transition-opacity duration-500 ${
          runtime.isExcludedInPrivate ? "opacity-35 grayscale-[45%]" : "opacity-100"
        }`}
      >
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
        </div>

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
          </div>
        )}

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
  stageViewMode = "rig3d",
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

  const showRig3D = webglReady && !lowPower3d && stageViewMode === "rig3d";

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
      {webglReady && !lowPower3d && (
        <div className={showRig3D ? "h-full w-full" : "pointer-events-none absolute inset-0"}>
          <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0, 1.48, 3.85], fov: 40 }}>
            {showRig3D ? (
              <Rig3DScene
                characters={characters}
                scene={scene}
                runtimeByCharId={runtimeByCharId}
                posture={posture}
                pointerOffset={pointerOffset}
                lowPower3d={lowPower3d}
                statusLabels={statusLabels}
              />
            ) : (
              <>
                <ambientLight
                  intensity={scene.time_of_day === "night" ? 0.55 : 0.9}
                  color={scene.ambient_light_hex}
                />
                <SeasonalParticles particleType={scene.particle_type} lowPower={lowPower3d} />
              </>
            )}
          </Canvas>
        </div>
      )}

      {/* Top Status Nameplates for 3D Rig mode (rendered in crisp HTML overlay — zero Drei portal conflicts) */}
      {showRig3D && (
        <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex items-center justify-center gap-4 pr-36 sm:justify-start sm:pl-4">
          {characters.map((ch) => {
            const rt = runtimeByCharId[ch.id] || {
              cue: "breathe_calm" as AnimationCue,
              isSpeaking: false,
              isExcludedInPrivate: false,
              isAllowedInPrivate: false,
            };
            const name = ch.custom_name || (ch.gender === "male" ? "Doniyor" : "Laylo");
            const label = rt.isExcludedInPrivate
              ? statusLabels.earsCovered
              : rt.isSpeaking
              ? statusLabels.speaking
              : statusLabels.listening;
            return (
              <div
                key={ch.id}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-md transition-all ${
                  rt.isSpeaking
                    ? "border-trion-pearl/85 bg-trion-deep/95 text-trion-pearl shadow-glow"
                    : rt.isExcludedInPrivate
                    ? "border-amber-400/50 bg-trion-midnight/90 text-amber-200"
                    : rt.isAllowedInPrivate
                    ? "border-emerald-400/50 bg-emerald-950/75 text-emerald-100"
                    : "border-trion-silver/30 bg-trion-midnight/80 text-trion-silver"
                }`}
              >
                {rt.isExcludedInPrivate ? (
                  <VolumeX className="h-3 w-3 text-amber-300" />
                ) : rt.isSpeaking ? (
                  <Volume2 className="h-3 w-3 animate-pulse text-trion-pearl" />
                ) : rt.isAllowedInPrivate ? (
                  <Lock className="h-3 w-3 text-emerald-300" />
                ) : null}
                <span className="font-semibold text-trion-pearl">{name}</span>
                <span className="opacity-45">•</span>
                <span>{label}</span>
              </div>
            );
          })}
        </div>
      )}

      {!showRig3D && (
        <div className="pointer-events-none relative z-10 flex h-full w-full items-end justify-center gap-2 px-3 pb-14 pt-3 sm:gap-6 sm:px-6">
          {characters.map((ch) => (
            <StudioPortraitActor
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
              partnerSpeaking={Boolean(anySpeakingId && anySpeakingId !== ch.id)}
              scene={scene}
              posture={posture}
              pointerOffset={pointerOffset}
              statusLabels={statusLabels}
            />
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Float, Html, OrbitControls } from "@react-three/drei";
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

function SeasonalParticles({
  particleType,
  lowPower,
}: {
  particleType: string;
  lowPower: boolean;
}) {
  const count = lowPower ? 30 : 90;
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, color, speed, driftDown } = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      arr[i * 3] = (Math.random() - 0.5) * 10;
      arr[i * 3 + 1] = Math.random() * 5.5 - 0.5;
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
        if (y < -1) y = 4.6;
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
        <bufferAttribute
          attach="attributes-position"
          count={count}
          array={positions}
          itemSize={3}
        />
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

function ProceduralCompanion({
  character,
  runtime,
  posture,
  poseMode,
  statusLabels,
}: {
  character: CharacterProfile;
  runtime: CharacterRuntimeState;
  posture: "stand" | "sit" | "walk";
  poseMode: "splash" | "chat";
  statusLabels: Stage3DProps["statusLabels"];
}) {
  const rootRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const mouthRef = useRef<THREE.Mesh>(null);
  const leftEyeRef = useRef<THREE.Mesh>(null);
  const rightEyeRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Mesh>(null);
  const rightLegRef = useRef<THREE.Mesh>(null);

  const isMale = character.gender === "male";
  const baseX = poseMode === "splash" ? (isMale ? -0.34 : 0.34) : isMale ? -1.05 : 1.05;
  const skinColor = isMale ? "#e7c3a8" : "#f0cfb8";
  const hairColor = isMale ? "#1b2030" : "#2b2438";
  const outfitColor = character.appearance?.primary_color || (isMale ? "#252C40" : "#2E3752");
  const accentColor = character.appearance?.accent_color || "#B9C0CE";

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const cue: AnimationCue = runtime.isExcludedInPrivate ? "cover_ears" : runtime.cue;
    const elapsedSpeechMs = runtime.isSpeaking ? performance.now() - runtime.speechStartedAt : 0;
    const visemeWeight = runtime.isSpeaking
      ? animationManager.sampleVisemeWeight(runtime.visemes, elapsedSpeechMs)
      : 0;

    const anim = animationManager.computeTargets(
      cue,
      t,
      runtime.isSpeaking,
      visemeWeight,
      character.slot
    );

    if (rootRef.current) {
      let targetX = baseX;
      let targetZ = 0;
      let targetRotY = isMale ? 0.16 : -0.16;
      let targetY = posture === "sit" ? -0.35 : 0;

      if (poseMode === "splash") {
        // Back-to-back arms-crossed premium pose
        targetRotY = isMale ? -Math.PI / 2 - 0.18 : Math.PI / 2 + 0.18;
      } else if (runtime.isExcludedInPrivate) {
        targetX = isMale ? -1.65 : 1.65;
        targetZ = -1.25;
        targetRotY = isMale ? -2.2 : 2.2;
      } else if (runtime.isAllowedInPrivate) {
        targetX = isMale ? -0.35 : 0.35;
        targetZ = 0.45;
        targetRotY = 0;
      } else if (posture === "walk") {
        targetY += Math.abs(Math.sin(t * 4)) * 0.04;
      }

      rootRef.current.position.x = THREE.MathUtils.lerp(rootRef.current.position.x, targetX, 0.08);
      rootRef.current.position.y = THREE.MathUtils.lerp(rootRef.current.position.y, targetY, 0.08);
      rootRef.current.position.z = THREE.MathUtils.lerp(rootRef.current.position.z, targetZ, 0.08);
      rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, targetRotY, 0.08);
    }

    if (headRef.current) {
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, anim.headYaw, 0.12);
      headRef.current.rotation.x = THREE.MathUtils.lerp(headRef.current.rotation.x, anim.headPitch, 0.12);
      headRef.current.rotation.z = THREE.MathUtils.lerp(headRef.current.rotation.z, anim.headRoll, 0.12);
    }

    if (mouthRef.current) {
      const sy = Math.max(0.25, anim.mouthOpen * 2.4 + anim.smile * 0.35);
      const sx = 1 + anim.smile * 0.38;
      mouthRef.current.scale.set(sx, sy, 1);
    }

    const eyeScaleY = Math.max(0.08, 1 - anim.blink);
    if (leftEyeRef.current) leftEyeRef.current.scale.y = eyeScaleY;
    if (rightEyeRef.current) rightEyeRef.current.scale.y = eyeScaleY;

    if (leftArmRef.current && rightArmRef.current) {
      if (poseMode === "splash") {
        // Arms crossed over chest
        leftArmRef.current.rotation.set(-0.9, 0, -0.65);
        rightArmRef.current.rotation.set(-0.9, 0, 0.65);
      } else if (anim.isEarsCovered) {
        // Raise both hands to cover ears
        leftArmRef.current.rotation.set(-0.4, 0, 2.35);
        rightArmRef.current.rotation.set(-0.4, 0, -2.35);
      } else if (cue === "wave_goodbye") {
        leftArmRef.current.rotation.set(0, 0, 0.12);
        rightArmRef.current.rotation.set(0, 0, -2.4 + Math.sin(t * 8) * 0.35);
      } else if (runtime.isSpeaking) {
        leftArmRef.current.rotation.set(-0.35 + Math.sin(t * 3.5) * 0.18, 0, 0.25);
        rightArmRef.current.rotation.set(-0.45 + Math.cos(t * 3.8) * 0.2, 0, -0.25);
      } else {
        leftArmRef.current.rotation.set(Math.sin(t * 1.1) * 0.04, 0, 0.14);
        rightArmRef.current.rotation.set(-Math.sin(t * 1.1) * 0.04, 0, -0.14);
      }
    }

    if (leftLegRef.current && rightLegRef.current) {
      if (posture === "sit") {
        leftLegRef.current.rotation.x = -1.35;
        rightLegRef.current.rotation.x = -1.35;
      } else if (posture === "walk") {
        leftLegRef.current.rotation.x = Math.sin(t * 4) * 0.35;
        rightLegRef.current.rotation.x = -Math.sin(t * 4) * 0.35;
      } else {
        leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, 0.1);
        rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, 0.1);
      }
    }
  });

  const displayName = character.custom_name || (isMale ? "Friend 1" : "Friend 2");
  const statusBadge = runtime.isExcludedInPrivate
    ? statusLabels.earsCovered
    : runtime.isSpeaking
    ? statusLabels.speaking
    : statusLabels.listening;

  return (
    <group ref={rootRef} position={[baseX, 0, 0]}>
      {/* Head & Facial Rig */}
      <group ref={headRef} position={[0, 1.48, 0]}>
        <mesh castShadow>
          <sphereGeometry args={[0.22, 32, 32]} />
          <meshStandardMaterial color={skinColor} roughness={0.55} />
        </mesh>

        {/* Hair */}
        <mesh position={[0, 0.07, -0.02]} castShadow>
          <sphereGeometry args={[0.23, 28, 28, 0, Math.PI * 2, 0, isMale ? 1.75 : 2.25]} />
          <meshStandardMaterial color={hairColor} roughness={0.45} />
        </mesh>
        {!isMale && (
          <>
            <mesh position={[-0.17, -0.12, -0.04]} castShadow>
              <capsuleGeometry args={[0.065, 0.24, 8, 12]} />
              <meshStandardMaterial color={hairColor} roughness={0.45} />
            </mesh>
            <mesh position={[0.17, -0.12, -0.04]} castShadow>
              <capsuleGeometry args={[0.065, 0.24, 8, 12]} />
              <meshStandardMaterial color={hairColor} roughness={0.45} />
            </mesh>
          </>
        )}

        {/* Eyes */}
        <mesh ref={leftEyeRef} position={[-0.075, 0.025, 0.195]}>
          <sphereGeometry args={[0.024, 16, 16]} />
          <meshStandardMaterial color="#111522" roughness={0.2} />
        </mesh>
        <mesh ref={rightEyeRef} position={[0.075, 0.025, 0.195]}>
          <sphereGeometry args={[0.024, 16, 16]} />
          <meshStandardMaterial color="#111522" roughness={0.2} />
        </mesh>

        {/* Glasses accessory if selected */}
        {character.appearance?.accessory === "minimal_glasses" && (
          <group position={[0, 0.025, 0.215]}>
            <mesh position={[-0.075, 0, 0]}>
              <torusGeometry args={[0.04, 0.006, 8, 24]} />
              <meshStandardMaterial color="#B9C0CE" metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh position={[0.075, 0, 0]}>
              <torusGeometry args={[0.04, 0.006, 8, 24]} />
              <meshStandardMaterial color="#B9C0CE" metalness={0.8} roughness={0.2} />
            </mesh>
          </group>
        )}

        {/* Lip-sync Mouth */}
        <mesh ref={mouthRef} position={[0, -0.075, 0.2]}>
          <boxGeometry args={[0.07, 0.022, 0.02]} />
          <meshStandardMaterial color={isMale ? "#9b5a55" : "#b85f67"} roughness={0.4} />
        </mesh>
      </group>

      {/* Neck & Torso */}
      <mesh position={[0, 1.24, 0]}>
        <cylinderGeometry args={[0.065, 0.075, 0.14, 16]} />
        <meshStandardMaterial color={skinColor} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow>
        <capsuleGeometry args={[isMale ? 0.21 : 0.175, 0.42, 12, 24]} />
        <meshStandardMaterial color={outfitColor} roughness={0.5} metalness={0.12} />
      </mesh>
      {/* Accent Collar / Scarf */}
      <mesh position={[0, 1.16, 0.02]} rotation={[0.2, 0, 0]}>
        <torusGeometry args={[0.135, 0.028, 12, 28]} />
        <meshStandardMaterial color={accentColor} roughness={0.35} metalness={0.35} />
      </mesh>

      {/* Left Arm */}
      <group ref={leftArmRef} position={[isMale ? -0.27 : -0.23, 1.11, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <capsuleGeometry args={[0.055, 0.34, 8, 16]} />
          <meshStandardMaterial color={outfitColor} roughness={0.5} />
        </mesh>
        <mesh position={[0, -0.43, 0]}>
          <sphereGeometry args={[0.052, 16, 16]} />
          <meshStandardMaterial color={skinColor} roughness={0.55} />
        </mesh>
      </group>

      {/* Right Arm */}
      <group ref={rightArmRef} position={[isMale ? 0.27 : 0.23, 1.11, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <capsuleGeometry args={[0.055, 0.34, 8, 16]} />
          <meshStandardMaterial color={outfitColor} roughness={0.5} />
        </mesh>
        <mesh position={[0, -0.43, 0]}>
          <sphereGeometry args={[0.052, 16, 16]} />
          <meshStandardMaterial color={skinColor} roughness={0.55} />
        </mesh>
      </group>

      {/* Legs */}
      <mesh ref={leftLegRef} position={[-0.1, 0.35, 0]} castShadow>
        <capsuleGeometry args={[0.072, 0.52, 8, 16]} />
        <meshStandardMaterial color="#161b2c" roughness={0.65} />
      </mesh>
      <mesh ref={rightLegRef} position={[0.1, 0.35, 0]} castShadow>
        <capsuleGeometry args={[0.072, 0.52, 8, 16]} />
        <meshStandardMaterial color="#161b2c" roughness={0.65} />
      </mesh>

      {/* Floating Character Nameplate (chat mode) */}
      {poseMode === "chat" && (
        <Html position={[0, 1.92, 0]} center distanceFactor={6}>
          <div
            className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-md transition-all ${
              runtime.isSpeaking
                ? "border-trion-pearl/70 bg-trion-deep/90 text-trion-pearl shadow-glow"
                : runtime.isExcludedInPrivate
                ? "border-amber-400/50 bg-trion-midnight/85 text-amber-200"
                : "border-trion-silver/30 bg-trion-midnight/75 text-trion-silver"
            }`}
          >
            <span className="font-semibold text-trion-pearl">{displayName}</span>
            <span className="mx-1.5 opacity-50">•</span>
            <span>{statusBadge}</span>
          </div>
        </Html>
      )}
    </group>
  );
}

export function Stage3D({
  characters,
  scene,
  runtimeByCharId,
  posture,
  poseMode = "chat",
  lowPower3d = false,
  statusLabels,
}: Stage3DProps) {
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    setWebglReady(detectWebGLSupport());
  }, []);

  if (!webglReady || lowPower3d) {
    return (
      <div
        className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-3xl border border-trion-silver/20"
        style={{
          background: `linear-gradient(180deg, ${scene.sky_top_hex} 0%, ${scene.sky_bottom_hex} 100%)`,
        }}
      >
        <div className="flex w-full max-w-xl items-center justify-around px-6">
          {characters.map((ch) => {
            const rt = runtimeByCharId[ch.id] || {
              cue: "idle_listen",
              isSpeaking: false,
              isExcludedInPrivate: false,
              isAllowedInPrivate: false,
              visemes: [],
              speechStartedAt: 0,
            };
            const name = ch.custom_name || (ch.gender === "male" ? "Companion 1" : "Companion 2");
            return (
              <div
                key={ch.id}
                className={`flex flex-col items-center gap-3 transition-all duration-500 ${
                  rt.isExcludedInPrivate ? "scale-90 opacity-40" : "scale-100 opacity-100"
                }`}
              >
                <div
                  className={`flex h-28 w-28 items-center justify-center rounded-full border-2 shadow-glow transition-transform ${
                    rt.isSpeaking ? "scale-110 border-trion-pearl" : "border-trion-silver/40"
                  }`}
                  style={{ backgroundColor: ch.appearance?.primary_color || "#252C40" }}
                >
                  <span className="text-2xl font-semibold text-trion-pearl">
                    {name.slice(0, 2).toUpperCase()}
                  </span>
                </div>
                <div className="rounded-full border border-trion-silver/30 bg-trion-midnight/80 px-3 py-1 text-xs text-trion-pearl">
                  {name} •{" "}
                  {rt.isExcludedInPrivate
                    ? statusLabels.earsCovered
                    : rt.isSpeaking
                    ? statusLabels.speaking
                    : statusLabels.listening}
                </div>
              </div>
            );
          })}
        </div>
        {!webglReady && (
          <div className="absolute bottom-3 rounded-full bg-trion-midnight/85 px-3 py-1 text-[11px] text-trion-silver">
            WebGL unavailable — Lightweight 2D companion stage active
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-3xl border border-trion-silver/20"
      style={{
        background: `linear-gradient(180deg, ${scene.sky_top_hex} 0%, ${scene.sky_bottom_hex} 100%)`,
      }}
    >
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{
          position: poseMode === "splash" ? [0, 1.35, 3.1] : [0, 1.45, 3.85],
          fov: 40,
        }}
      >
        <ambientLight intensity={scene.time_of_day === "night" ? 0.55 : 0.85} color={scene.ambient_light_hex} />
        <directionalLight
          position={[3, 5, 4]}
          intensity={scene.time_of_day === "night" ? 0.9 : 1.45}
          color={scene.ambient_light_hex}
          castShadow
        />
        <pointLight position={[0, 2.5, -2.5]} intensity={1.2} color="#B9C0CE" />

        <SeasonalParticles particleType={scene.particle_type} lowPower={lowPower3d} />

        {/* Subtle Reflective Studio Platform */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
          <circleGeometry args={[3.4, 48]} />
          <meshStandardMaterial
            color="#111522"
            roughness={0.35}
            metalness={0.45}
            transparent
            opacity={0.72}
          />
        </mesh>
        <ContactShadows position={[0, 0, 0]} opacity={0.45} scale={7} blur={2.2} far={3} />

        <Float speed={poseMode === "splash" ? 0.8 : 0.35} rotationIntensity={0} floatIntensity={0.04}>
          {characters.map((ch) => (
            <ProceduralCompanion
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
              posture={posture}
              poseMode={poseMode}
              statusLabels={statusLabels}
            />
          ))}
        </Float>

        {poseMode === "chat" && (
          <OrbitControls
            enablePan={false}
            minDistance={2.6}
            maxDistance={5.8}
            minPolarAngle={Math.PI / 3.2}
            maxPolarAngle={Math.PI / 2.05}
          />
        )}
      </Canvas>
    </div>
  );
}

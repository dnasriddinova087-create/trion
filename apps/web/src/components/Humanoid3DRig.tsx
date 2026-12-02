"use client";

import React, { Component, Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

import { animationManager } from "@/lib/animationStateManager";
import type {
  AnimationCue,
  CharacterProfile,
  EmotionState,
  GazeTarget,
  VisemeFrame,
} from "@/lib/types";

export interface RigRuntimeInput {
  cue: AnimationCue;
  emotion: EmotionState | string;
  gazeTarget: GazeTarget;
  isSpeaking: boolean;
  isExcludedInPrivate: boolean;
  isAllowedInPrivate: boolean;
  visemes: VisemeFrame[];
  speechStartedAt: number;
  targetPos: [number, number];
  isSeated: boolean;
}

interface GLBErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

class GLBErrorBoundary extends Component<GLBErrorBoundaryProps, { hasError: boolean }> {
  constructor(props: GLBErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function GLBModelInstance({
  url,
  character,
  runtime,
  isPartnerSpeaking,
  pointerOffset,
}: {
  url: string;
  character: CharacterProfile;
  runtime: RigRuntimeInput;
  isPartnerSpeaking: boolean;
  pointerOffset: { x: number; y: number };
}) {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => cloneSkeleton(gltf.scene), [gltf.scene]);
  const mixer = useMemo(() => new THREE.AnimationMixer(cloned), [cloned]);
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (gltf.animations && gltf.animations.length > 0) {
      const action = mixer.clipAction(gltf.animations[0]);
      action.play();
      return () => {
        action.stop();
      };
    }
    return undefined;
  }, [gltf.animations, mixer]);

  useFrame(({ clock }, delta) => {
    mixer.update(delta);
    const t = clock.getElapsedTime();
    const elapsedSpeechMs = runtime.isSpeaking ? performance.now() - runtime.speechStartedAt : 0;
    const visemeWeight = runtime.isSpeaking
      ? animationManager.sampleVisemeWeight(runtime.visemes, elapsedSpeechMs)
      : 0;

    const pose = animationManager.computeSkeletalPose({
      cue: runtime.isExcludedInPrivate ? "cover_ears" : runtime.cue,
      emotion: runtime.emotion,
      gazeTarget: runtime.gazeTarget,
      timeSec: t,
      slot: character.slot,
      isSpeaking: runtime.isSpeaking,
      isPartnerSpeaking,
      isSeated: runtime.isSeated,
      isWalking: false,
      walkSpeed: 0,
      mouthVisemeWeight: visemeWeight,
      pointerX: pointerOffset.x,
      pointerY: pointerOffset.y,
    });

    if (groupRef.current) {
      groupRef.current.position.x = THREE.MathUtils.damp(
        groupRef.current.position.x,
        runtime.targetPos[0],
        5,
        delta
      );
      groupRef.current.position.z = THREE.MathUtils.damp(
        groupRef.current.position.z,
        runtime.targetPos[1],
        5,
        delta
      );
      groupRef.current.position.y = THREE.MathUtils.damp(
        groupRef.current.position.y,
        pose.hipY,
        8,
        delta
      );
    }

    // Bind ARKit / Oculus blendshapes and common humanoid bone names automatically
    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        const dict = mesh.morphTargetDictionary;
        const inf = mesh.morphTargetInfluences;
        const setMorph = (keys: string[], value: number) => {
          for (const k of keys) {
            const idx = dict[k];
            if (idx !== undefined) {
              inf[idx] = THREE.MathUtils.damp(inf[idx], value, 14, delta);
            }
          }
        };
        setMorph(["mouthOpen", "jawOpen", "viseme_aa", "viseme_O"], pose.mouthOpen);
        setMorph(["mouthSmile", "mouthSmileLeft", "mouthSmileRight"], Math.max(0, pose.mouthSmile));
        setMorph(["eyeBlinkLeft", "eyeBlinkRight", "eyesClosed"], pose.blink);
        setMorph(["browInnerUp", "browOuterUpLeft", "browOuterUpRight"], pose.browLift);
      }
      if ((obj as THREE.Bone).isBone) {
        const name = obj.name.toLowerCase();
        if (name.includes("head")) {
          obj.rotation.y = THREE.MathUtils.damp(obj.rotation.y, pose.headYaw, 8, delta);
          obj.rotation.x = THREE.MathUtils.damp(obj.rotation.x, pose.headPitch, 8, delta);
          obj.rotation.z = THREE.MathUtils.damp(obj.rotation.z, pose.headRoll, 8, delta);
        }
      }
    });
  });

  return (
    <group ref={groupRef} position={[runtime.targetPos[0], 0, runtime.targetPos[1]]}>
      <primitive object={cloned} />
    </group>
  );
}

/**
 * Hierarchical 3D Skeletal Rigged Humanoid with:
 * - Articulated pelvis, spine, chest, neck, head
 * - Expressive eyelids, iris tracking, eyebrows, viseme jaw/lips
 * - Articulated shoulders, elbows, hands (chin-touching thinking, ear-covering, gestures)
 * - Grounded thigh/knee/foot locomotion (anti-slide stride + bench sitting)
 */
export function Articulated3DHumanoid({
  character,
  partnerPosRef,
  ownPosRef,
  runtime,
  isPartnerSpeaking,
  pointerOffset,
  statusLabel,
}: {
  character: CharacterProfile;
  partnerPosRef: React.MutableRefObject<THREE.Vector2>;
  ownPosRef: React.MutableRefObject<THREE.Vector2>;
  runtime: RigRuntimeInput;
  isPartnerSpeaking: boolean;
  pointerOffset: { x: number; y: number };
  statusLabel: string;
}) {
  const isMale = character.gender === "male";
  const displayName = character.custom_name || (isMale ? "Doniyor" : "Laylo");

  const rootRef = useRef<THREE.Group>(null);
  const hipsRef = useRef<THREE.Group>(null);
  const spineRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  const leftEyelidRef = useRef<THREE.Mesh>(null);
  const rightEyelidRef = useRef<THREE.Mesh>(null);
  const leftIrisRef = useRef<THREE.Mesh>(null);
  const rightIrisRef = useRef<THREE.Mesh>(null);
  const leftBrowRef = useRef<THREE.Mesh>(null);
  const rightBrowRef = useRef<THREE.Mesh>(null);
  const upperLipRef = useRef<THREE.Mesh>(null);
  const jawGroupRef = useRef<THREE.Group>(null);

  const leftShoulderRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightShoulderRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);

  const leftThighRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightThighRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);

  const skinColor = isMale ? "#ebc6ac" : "#f3d4be";
  const hairColor = isMale ? "#151924" : "#241c2c";
  const coatColor = character.appearance?.primary_color || (isMale ? "#252C40" : "#2E3752");
  const accentColor = character.appearance?.accent_color || "#F4F5F7";
  const pantsColor = isMale ? "#131722" : "#181d2b";
  const shoeColor = "#0d1018";

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();

    // 1. Grounded Locomotion with Anti-Collision & Stage Bounds
    const desired = new THREE.Vector2(runtime.targetPos[0], runtime.targetPos[1]);
    if (runtime.isExcludedInPrivate) {
      desired.set(isMale ? -1.85 : 1.85, -1.05);
    } else if (runtime.isAllowedInPrivate) {
      desired.set(isMale ? -0.32 : 0.32, 0.45);
    }

    // Clamp to stage bounds
    desired.x = THREE.MathUtils.clamp(desired.x, -2.05, 2.05);
    desired.y = THREE.MathUtils.clamp(desired.y, -1.2, 1.0);

    // Anti-collision separation from partner
    const toPartner = ownPosRef.current.clone().sub(partnerPosRef.current);
    const distPartner = toPartner.length();
    if (distPartner < 0.85 && distPartner > 0.001) {
      const push = toPartner.normalize().multiplyScalar((0.85 - distPartner) * 0.5);
      desired.add(push);
    }

    const stepVec = desired.clone().sub(ownPosRef.current);
    const dist = stepVec.length();
    const isWalking = dist > 0.04;
    const walkSpeed = Math.min(1, dist * 2.2);

    if (isWalking) {
      const moveAmt = Math.min(dist, dt * 1.45);
      ownPosRef.current.add(stepVec.normalize().multiplyScalar(moveAmt));
    }

    if (rootRef.current) {
      rootRef.current.position.x = ownPosRef.current.x;
      rootRef.current.position.z = ownPosRef.current.y;
      const targetFacing = runtime.isExcludedInPrivate
        ? isMale
          ? -2.1
          : 2.1
        : isWalking
        ? Math.atan2(stepVec.x, stepVec.y) * 0.45
        : isMale
        ? 0.16
        : -0.16;
      rootRef.current.rotation.y = THREE.MathUtils.damp(rootRef.current.rotation.y, targetFacing, 6, dt);
    }

    // 2. Skeletal Pose & Facial Blendshapes
    const elapsedSpeechMs = runtime.isSpeaking ? performance.now() - runtime.speechStartedAt : 0;
    const visemeWeight = runtime.isSpeaking
      ? animationManager.sampleVisemeWeight(runtime.visemes, elapsedSpeechMs)
      : 0;

    const pose = animationManager.computeSkeletalPose({
      cue: runtime.isExcludedInPrivate ? "cover_ears" : runtime.cue,
      emotion: runtime.emotion,
      gazeTarget: runtime.gazeTarget,
      timeSec: t,
      slot: character.slot,
      isSpeaking: runtime.isSpeaking,
      isPartnerSpeaking,
      isSeated: runtime.isSeated && !isWalking,
      isWalking,
      walkSpeed,
      mouthVisemeWeight: visemeWeight,
      pointerX: pointerOffset.x,
      pointerY: pointerOffset.y,
    });

    if (hipsRef.current) {
      hipsRef.current.position.y = THREE.MathUtils.damp(hipsRef.current.position.y, 0.86 + pose.hipY, 10, dt);
    }
    if (spineRef.current) {
      spineRef.current.rotation.x = THREE.MathUtils.damp(spineRef.current.rotation.x, pose.spinePitch, 8, dt);
      spineRef.current.rotation.y = THREE.MathUtils.damp(spineRef.current.rotation.y, pose.spineYaw, 8, dt);
      spineRef.current.rotation.z = THREE.MathUtils.damp(spineRef.current.rotation.z, pose.spineRoll, 8, dt);
    }
    if (headRef.current) {
      headRef.current.rotation.y = THREE.MathUtils.damp(headRef.current.rotation.y, pose.headYaw, 10, dt);
      headRef.current.rotation.x = THREE.MathUtils.damp(headRef.current.rotation.x, pose.headPitch, 10, dt);
      headRef.current.rotation.z = THREE.MathUtils.damp(headRef.current.rotation.z, pose.headRoll, 10, dt);
    }

    // Facial Blendshapes
    const blinkScale = Math.max(0.05, pose.blink);
    if (leftEyelidRef.current) {
      leftEyelidRef.current.scale.y = blinkScale;
      leftEyelidRef.current.visible = pose.blink > 0.08;
    }
    if (rightEyelidRef.current) {
      rightEyelidRef.current.scale.y = blinkScale;
      rightEyelidRef.current.visible = pose.blink > 0.08;
    }
    if (leftIrisRef.current && rightIrisRef.current) {
      leftIrisRef.current.position.x = -0.058 + pose.eyeLookX * 0.014;
      leftIrisRef.current.position.y = 0.018 + pose.eyeLookY * 0.01;
      rightIrisRef.current.position.x = 0.058 + pose.eyeLookX * 0.014;
      rightIrisRef.current.position.y = 0.018 + pose.eyeLookY * 0.01;
      const eyeScale = 1 + pose.eyeWide * 0.25;
      leftIrisRef.current.scale.setScalar(eyeScale);
      rightIrisRef.current.scale.setScalar(eyeScale);
    }
    if (leftBrowRef.current && rightBrowRef.current) {
      const browY = 0.068 + pose.browLift * 0.018 - pose.browFurrow * 0.012;
      leftBrowRef.current.position.y = THREE.MathUtils.damp(leftBrowRef.current.position.y, browY, 12, dt);
      rightBrowRef.current.position.y = THREE.MathUtils.damp(rightBrowRef.current.position.y, browY, 12, dt);
      leftBrowRef.current.rotation.z = THREE.MathUtils.damp(
        leftBrowRef.current.rotation.z,
        pose.browFurrow * 0.24 - pose.browLift * 0.08,
        12,
        dt
      );
      rightBrowRef.current.rotation.z = THREE.MathUtils.damp(
        rightBrowRef.current.rotation.z,
        -pose.browFurrow * 0.24 + pose.browLift * 0.08,
        12,
        dt
      );
    }
    if (jawGroupRef.current && upperLipRef.current) {
      const openDrop = pose.mouthOpen * 0.028;
      jawGroupRef.current.position.y = THREE.MathUtils.damp(jawGroupRef.current.position.y, -0.068 - openDrop, 22, dt);
      const smileWidth = 1 + pose.mouthSmile * 0.32;
      upperLipRef.current.scale.x = THREE.MathUtils.damp(upperLipRef.current.scale.x, smileWidth, 14, dt);
    }

    // Arms & Hands
    if (leftShoulderRef.current) {
      leftShoulderRef.current.rotation.x = THREE.MathUtils.damp(leftShoulderRef.current.rotation.x, pose.leftShoulderX, 9, dt);
      leftShoulderRef.current.rotation.z = THREE.MathUtils.damp(leftShoulderRef.current.rotation.z, pose.leftShoulderZ, 9, dt);
    }
    if (leftElbowRef.current) {
      leftElbowRef.current.rotation.x = THREE.MathUtils.damp(leftElbowRef.current.rotation.x, pose.leftElbowX, 9, dt);
    }
    if (rightShoulderRef.current) {
      rightShoulderRef.current.rotation.x = THREE.MathUtils.damp(rightShoulderRef.current.rotation.x, pose.rightShoulderX, 9, dt);
      rightShoulderRef.current.rotation.z = THREE.MathUtils.damp(rightShoulderRef.current.rotation.z, pose.rightShoulderZ, 9, dt);
    }
    if (rightElbowRef.current) {
      rightElbowRef.current.rotation.x = THREE.MathUtils.damp(rightElbowRef.current.rotation.x, pose.rightElbowX, 9, dt);
    }

    // Grounded Legs
    if (leftThighRef.current) {
      leftThighRef.current.rotation.x = THREE.MathUtils.damp(leftThighRef.current.rotation.x, pose.leftThighX, 10, dt);
    }
    if (leftKneeRef.current) {
      leftKneeRef.current.rotation.x = THREE.MathUtils.damp(leftKneeRef.current.rotation.x, pose.leftKneeX, 10, dt);
    }
    if (rightThighRef.current) {
      rightThighRef.current.rotation.x = THREE.MathUtils.damp(rightThighRef.current.rotation.x, pose.rightThighX, 10, dt);
    }
    if (rightKneeRef.current) {
      rightKneeRef.current.rotation.x = THREE.MathUtils.damp(rightKneeRef.current.rotation.x, pose.rightKneeX, 10, dt);
    }
  });

  // Check if user dropped in a custom .glb URL
  const hasExternalGLB =
    character.model_asset_url &&
    (character.model_asset_url.endsWith(".glb") || character.model_asset_url.endsWith(".gltf"));

  const proceduralRig = (
    <group ref={rootRef} position={[runtime.targetPos[0], 0, runtime.targetPos[1]]}>
      <group ref={hipsRef} position={[0, 0.86, 0]}>
        {/* Pelvis */}
        <mesh castShadow>
          <boxGeometry args={[isMale ? 0.28 : 0.25, 0.14, 0.16]} />
          <meshStandardMaterial color={pantsColor} roughness={0.65} />
        </mesh>

        {/* Spine -> Chest -> Neck -> Head */}
        <group ref={spineRef} position={[0, 0.08, 0]}>
          {/* Lower Torso / Inner Shirt */}
          <mesh position={[0, 0.16, 0]} castShadow>
            <cylinderGeometry args={[isMale ? 0.145 : 0.125, isMale ? 0.135 : 0.115, 0.26, 20]} />
            <meshStandardMaterial color={accentColor} roughness={0.55} />
          </mesh>
          {/* Tailored Jacket / Upper Chest */}
          <mesh position={[0, 0.34, 0]} castShadow>
            <capsuleGeometry args={[isMale ? 0.165 : 0.14, 0.24, 12, 24]} />
            <meshStandardMaterial color={coatColor} roughness={0.5} metalness={0.08} />
          </mesh>
          {/* Collar */}
          <mesh position={[0, 0.51, 0.02]} rotation={[0.25, 0, 0]}>
            <torusGeometry args={[0.095, 0.022, 10, 24]} />
            <meshStandardMaterial color={accentColor} roughness={0.45} />
          </mesh>

          {/* Neck */}
          <mesh position={[0, 0.56, 0]}>
            <cylinderGeometry args={[0.048, 0.056, 0.12, 16]} />
            <meshStandardMaterial color={skinColor} roughness={0.55} />
          </mesh>

          {/* Head */}
          <group ref={headRef} position={[0, 0.72, 0.01]}>
            {/* Skull */}
            <mesh castShadow>
              <sphereGeometry args={[0.145, 32, 32]} />
              <meshStandardMaterial color={skinColor} roughness={0.52} />
            </mesh>
            {/* Sculpted Jaw / Chin */}
            <mesh position={[0, -0.055, 0.035]}>
              <sphereGeometry args={[0.105, 24, 24]} />
              <meshStandardMaterial color={skinColor} roughness={0.52} />
            </mesh>
            {/* Nose */}
            <mesh position={[0, -0.015, 0.142]} rotation={[-0.2, 0, 0]}>
              <coneGeometry args={[0.018, 0.045, 12]} />
              <meshStandardMaterial color={skinColor} roughness={0.55} />
            </mesh>
            {/* Ears */}
            <mesh position={[-0.142, 0, -0.005]}>
              <sphereGeometry args={[0.025, 12, 12]} />
              <meshStandardMaterial color={skinColor} roughness={0.55} />
            </mesh>
            <mesh position={[0.142, 0, -0.005]}>
              <sphereGeometry args={[0.025, 12, 12]} />
              <meshStandardMaterial color={skinColor} roughness={0.55} />
            </mesh>

            {/* Hair */}
            <mesh position={[0, 0.045, -0.015]} castShadow>
              <sphereGeometry args={[0.154, 28, 28, 0, Math.PI * 2, 0, isMale ? 1.72 : 2.15]} />
              <meshStandardMaterial color={hairColor} roughness={0.42} />
            </mesh>
            {!isMale && (
              <>
                <mesh position={[-0.12, -0.08, -0.035]} castShadow>
                  <capsuleGeometry args={[0.045, 0.2, 8, 12]} />
                  <meshStandardMaterial color={hairColor} roughness={0.42} />
                </mesh>
                <mesh position={[0.12, -0.08, -0.035]} castShadow>
                  <capsuleGeometry args={[0.045, 0.2, 8, 12]} />
                  <meshStandardMaterial color={hairColor} roughness={0.42} />
                </mesh>
              </>
            )}

            {/* Eyes (Sclera + Iris + Blink Eyelids) */}
            <mesh position={[-0.058, 0.018, 0.125]}>
              <sphereGeometry args={[0.021, 16, 16]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.2} />
            </mesh>
            <mesh position={[0.058, 0.018, 0.125]}>
              <sphereGeometry args={[0.021, 16, 16]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.2} />
            </mesh>
            <mesh ref={leftIrisRef} position={[-0.058, 0.018, 0.141]}>
              <sphereGeometry args={[0.012, 14, 14]} />
              <meshStandardMaterial color="#181c28" roughness={0.15} />
            </mesh>
            <mesh ref={rightIrisRef} position={[0.058, 0.018, 0.141]}>
              <sphereGeometry args={[0.012, 14, 14]} />
              <meshStandardMaterial color="#181c28" roughness={0.15} />
            </mesh>
            <mesh ref={leftEyelidRef} position={[-0.058, 0.018, 0.144]} visible={false}>
              <boxGeometry args={[0.042, 0.038, 0.012]} />
              <meshStandardMaterial color={skinColor} roughness={0.55} />
            </mesh>
            <mesh ref={rightEyelidRef} position={[0.058, 0.018, 0.144]} visible={false}>
              <boxGeometry args={[0.042, 0.038, 0.012]} />
              <meshStandardMaterial color={skinColor} roughness={0.55} />
            </mesh>

            {/* Animated Eyebrows */}
            <mesh ref={leftBrowRef} position={[-0.058, 0.068, 0.136]}>
              <boxGeometry args={[0.046, 0.009, 0.012]} />
              <meshStandardMaterial color={hairColor} roughness={0.5} />
            </mesh>
            <mesh ref={rightBrowRef} position={[0.058, 0.068, 0.136]}>
              <boxGeometry args={[0.046, 0.009, 0.012]} />
              <meshStandardMaterial color={hairColor} roughness={0.5} />
            </mesh>

            {/* Articulated Lips & Viseme Jaw */}
            <mesh ref={upperLipRef} position={[0, -0.056, 0.138]}>
              <boxGeometry args={[0.052, 0.01, 0.014]} />
              <meshStandardMaterial color={isMale ? "#a6645d" : "#c45f6b"} roughness={0.38} />
            </mesh>
            <group ref={jawGroupRef} position={[0, -0.068, 0.136]}>
              <mesh>
                <boxGeometry args={[0.046, 0.012, 0.014]} />
                <meshStandardMaterial color={isMale ? "#9e5c55" : "#ba5864"} roughness={0.38} />
              </mesh>
            </group>
          </group>

          {/* Left Arm Hierarchy */}
          <group ref={leftShoulderRef} position={[isMale ? -0.21 : -0.18, 0.45, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <capsuleGeometry args={[0.046, 0.22, 8, 16]} />
              <meshStandardMaterial color={coatColor} roughness={0.5} />
            </mesh>
            <group ref={leftElbowRef} position={[0, -0.28, 0]}>
              <mesh position={[0, -0.12, 0]} castShadow>
                <capsuleGeometry args={[0.04, 0.2, 8, 16]} />
                <meshStandardMaterial color={coatColor} roughness={0.5} />
              </mesh>
              {/* Hand */}
              <mesh position={[0, -0.25, 0.01]}>
                <sphereGeometry args={[0.038, 14, 14]} />
                <meshStandardMaterial color={skinColor} roughness={0.55} />
              </mesh>
            </group>
          </group>

          {/* Right Arm Hierarchy */}
          <group ref={rightShoulderRef} position={[isMale ? 0.21 : 0.18, 0.45, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <capsuleGeometry args={[0.046, 0.22, 8, 16]} />
              <meshStandardMaterial color={coatColor} roughness={0.5} />
            </mesh>
            <group ref={rightElbowRef} position={[0, -0.28, 0]}>
              <mesh position={[0, -0.12, 0]} castShadow>
                <capsuleGeometry args={[0.04, 0.2, 8, 16]} />
                <meshStandardMaterial color={coatColor} roughness={0.5} />
              </mesh>
              {/* Hand */}
              <mesh position={[0, -0.25, 0.01]}>
                <sphereGeometry args={[0.038, 14, 14]} />
                <meshStandardMaterial color={skinColor} roughness={0.55} />
              </mesh>
            </group>
          </group>
        </group>

        {/* Left Leg Hierarchy */}
        <group ref={leftThighRef} position={[-0.085, -0.05, 0]}>
          <mesh position={[0, -0.2, 0]} castShadow>
            <capsuleGeometry args={[0.062, 0.34, 8, 16]} />
            <meshStandardMaterial color={pantsColor} roughness={0.65} />
          </mesh>
          <group ref={leftKneeRef} position={[0, -0.42, 0]}>
            <mesh position={[0, -0.18, 0]} castShadow>
              <capsuleGeometry args={[0.05, 0.32, 8, 16]} />
              <meshStandardMaterial color={pantsColor} roughness={0.65} />
            </mesh>
            {/* Shoe */}
            <mesh position={[0, -0.37, 0.04]} castShadow>
              <boxGeometry args={[0.085, 0.055, 0.17]} />
              <meshStandardMaterial color={shoeColor} roughness={0.4} />
            </mesh>
          </group>
        </group>

        {/* Right Leg Hierarchy */}
        <group ref={rightThighRef} position={[0.085, -0.05, 0]}>
          <mesh position={[0, -0.2, 0]} castShadow>
            <capsuleGeometry args={[0.062, 0.34, 8, 16]} />
            <meshStandardMaterial color={pantsColor} roughness={0.65} />
          </mesh>
          <group ref={rightKneeRef} position={[0, -0.42, 0]}>
            <mesh position={[0, -0.18, 0]} castShadow>
              <capsuleGeometry args={[0.05, 0.32, 8, 16]} />
              <meshStandardMaterial color={pantsColor} roughness={0.65} />
            </mesh>
            {/* Shoe */}
            <mesh position={[0, -0.37, 0.04]} castShadow>
              <boxGeometry args={[0.085, 0.055, 0.17]} />
              <meshStandardMaterial color={shoeColor} roughness={0.4} />
            </mesh>
          </group>
        </group>

        {/* Floating Nameplate */}
        <Html position={[0, 1.08, 0]} center distanceFactor={6}>
          <div
            className={`whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-md transition-all ${
              runtime.isSpeaking
                ? "border-trion-pearl/85 bg-trion-deep/95 text-trion-pearl shadow-glow"
                : runtime.isExcludedInPrivate
                ? "border-amber-400/50 bg-trion-midnight/90 text-amber-200"
                : runtime.isAllowedInPrivate
                ? "border-emerald-400/50 bg-emerald-950/75 text-emerald-100"
                : "border-trion-silver/30 bg-trion-midnight/80 text-trion-silver"
            }`}
          >
            <span className="font-semibold text-trion-pearl">{displayName}</span>
            <span className="mx-1.5 opacity-50">•</span>
            <span>{statusLabel}</span>
          </div>
        </Html>
      </group>
    </group>
  );

  if (hasExternalGLB) {
    return (
      <GLBErrorBoundary fallback={proceduralRig}>
        <Suspense fallback={proceduralRig}>
          <GLBModelInstance
            url={character.model_asset_url}
            character={character}
            runtime={runtime}
            isPartnerSpeaking={isPartnerSpeaking}
            pointerOffset={pointerOffset}
          />
        </Suspense>
      </GLBErrorBoundary>
    );
  }

  return proceduralRig;
}

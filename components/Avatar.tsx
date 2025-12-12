import React, { useEffect, useRef, useState } from "react";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

// Add missing type definitions for R3F elements
declare global {
  namespace JSX {
    interface IntrinsicElements {
      group: any;
      primitive: any;
      skinnedMesh: any;
      // Define morph target properties on skinnedMesh to avoid TS errors if strict
      // In this case 'any' covers it.
    }
  }
}

// Preload models as per user's file structure
useGLTF.preload("/models/model.glb");
useGLTF.preload("/models/animations.glb");

interface AvatarProps {
  isSpeaking: boolean;
  animation?: string;
  facialExpression?: string;
  audioAnalyser?: AnalyserNode | null; // Used for real-time lip sync (Gemini Mode)
}

export function Avatar({ isSpeaking, animation = "Idle", facialExpression = "default", audioAnalyser }: AvatarProps) {
  const group = useRef<THREE.Group>(null);
  // @ts-ignore: GLTF types are complex
  const { nodes, materials, scene } = useGLTF("/models/model.glb") as any;
  // @ts-ignore
  const { animations } = useGLTF("/models/animations.glb") as any;
  const { actions } = useAnimations(animations, group);
  
  const [blink, setBlink] = useState(false);

  // --- Animation Control ---
  useEffect(() => {
    // Ensure we use the exact animation name requested or fallback nicely
    const animName = actions[animation] ? animation : "Idle";
    const action = actions[animName];
    
    // Stop all other actions
    Object.values(actions).forEach((a: any) => {
        if (a && a !== action && a.isRunning()) a.fadeOut(0.5);
    });

    if (action) {
      action.reset().fadeIn(0.5).play();
    }
  }, [animation, actions]);

  // --- Facial Expressions Config ---
  const facialExpressions: Record<string, Record<string, number>> = {
    default: {},
    smile: {
      browInnerUp: 0.17,
      eyeSquintLeft: 0.4,
      eyeSquintRight: 0.44,
      noseSneerLeft: 0.17,
      noseSneerRight: 0.14,
      mouthPressLeft: 0.61,
      mouthPressRight: 0.41,
    },
    funnyFace: {
        jawLeft: 0.63,
        mouthPucker: 0.53,
        noseSneerLeft: 1,
        noseSneerRight: 0.39,
        mouthLeft: 1,
        eyeLookUpLeft: 1,
        eyeLookUpRight: 1,
        cheekPuff: 0.99,
        mouthDimpleLeft: 0.41,
        mouthRollLower: 0.32,
        mouthSmileLeft: 0.35,
        mouthSmileRight: 0.35,
    },
    sad: {
      mouthFrownLeft: 1,
      mouthFrownRight: 1,
      mouthShrugLower: 0.78,
      browInnerUp: 0.45,
      eyeSquintLeft: 0.72,
      eyeSquintRight: 0.75,
      eyeLookDownLeft: 0.5,
      eyeLookDownRight: 0.5,
      jawForward: 1,
    },
    surprised: {
      eyeWideLeft: 0.5,
      eyeWideRight: 0.5,
      jawOpen: 0.35,
      mouthFunnel: 1,
      browInnerUp: 1,
    },
    angry: {
      browDownLeft: 1,
      browDownRight: 1,
      eyeSquintLeft: 1,
      eyeSquintRight: 1,
      jawForward: 1,
      jawLeft: 1,
      mouthShrugLower: 1,
      noseSneerLeft: 1,
      noseSneerRight: 0.42,
    },
  };

  // Helper to lerp morph targets
  const lerpMorphTarget = (target: string, value: number, speed = 0.1) => {
    scene.traverse((child: any) => {
      if (child.isSkinnedMesh && child.morphTargetDictionary) {
        const index = child.morphTargetDictionary[target];
        if (
          index === undefined ||
          child.morphTargetInfluences[index] === undefined
        ) {
          return;
        }
        child.morphTargetInfluences[index] = THREE.MathUtils.lerp(
          child.morphTargetInfluences[index],
          value,
          speed
        );
      }
    });
  };

  // Data array for audio analysis
  const [dataArray] = useState(() => new Uint8Array(32));
  
  // Visemes controlled by audio
  const visemeTargets = ['jawOpen', 'mouthFunnel', 'mouthPucker', 'mouthSmile', 'mouthSmileLeft', 'mouthSmileRight', 'mouthOpen'];

  // --- Frame Loop ---
  useFrame((state) => {
    // 1. Blinking
    lerpMorphTarget("eyeBlinkLeft", blink ? 1 : 0, 0.5);
    lerpMorphTarget("eyeBlinkRight", blink ? 1 : 0, 0.5);

    // 2. Facial Expressions
    // We iterate over the Head's dictionary to ensure we reset unused morphs,
    // BUT we skip viseme targets if we are speaking to avoid conflict.
    const mapping = facialExpressions[facialExpression] || facialExpressions.default;
    
    // We assume Wolf3D_Head contains the facial morphs
    const head = nodes.Wolf3D_Head;
    if (head && head.morphTargetDictionary) {
        Object.keys(head.morphTargetDictionary).forEach((key) => {
            // Skip blinks (handled above)
            if (key === "eyeBlinkLeft" || key === "eyeBlinkRight") return;
            
            // Skip lip sync targets if speaking
            if (isSpeaking && visemeTargets.includes(key)) return;

            if (mapping && mapping[key] !== undefined) {
               lerpMorphTarget(key, mapping[key], 0.1);
            } else {
               lerpMorphTarget(key, 0, 0.1);
            }
        });
    }

    // 3. Real-time Lip Sync (Volume + Oscillator Heuristic)
    if (isSpeaking) {
        let normalizedVol = 0;

        // --- A. CALCULATE VOLUME ---
        if (audioAnalyser) {
            // GEMINI MODE: Use Real Frequency Data
            try {
                audioAnalyser.getByteFrequencyData(dataArray);
                
                // Calculate RMS (average volume of low-mid freqs)
                let sum = 0;
                for(let i=0; i<16; i++) sum += dataArray[i];
                const avg = sum / 16;
                
                // Normalize (0 to 1). Boost slightly (x3) because speech is dynamic.
                normalizedVol = Math.min(1, (avg / 255) * 3.0);
            } catch(e) {
                // fallback
            }
        } else {
            // TEST MODE: Simulate Volume for Browser TTS
            // Create a pseudo-random speech envelope
            const t = state.clock.elapsedTime;
            // 25Hz sine = syllables
            const syll = Math.sin(t * 25);
            // 8Hz sine = word pacing
            const word = Math.sin(t * 8);
            
            // Combine: Only speak when 'word' wave is high, modulated by 'syll'
            normalizedVol = (syll * 0.5 + 0.5) * (word * 0.5 + 0.5);
            
            // Add noise for texture
            normalizedVol *= (0.3 + Math.random() * 0.7);
            
            // Silence gaps between words
            if (normalizedVol < 0.1) normalizedVol = 0; // Low threshold
            
            // Smooth dampening
            normalizedVol *= 0.8; 
        }

        // --- B. APPLY VISUALS ---
        const threshold = 0.05;

        if (normalizedVol > threshold) {
            // REFINED TUNING: Prevent "Wide Mouth" look
            // Max jaw open set to 0.2 (vs 1.0)
            const targetJaw = normalizedVol * 0.2;
            
            // Oscillator for vowel shapes (O, E, U)
            // Slower than volume changes
            const vowelTime = state.clock.elapsedTime * 12;
            const vowelMix = Math.sin(vowelTime);

            let targetFunnel = 0; // O shape
            let targetSmile = 0;  // E/I shape
            let targetPucker = 0; // U/W shape

            if (vowelMix > 0.5) {
                // O sound - use Funnel but capped
                targetFunnel = normalizedVol * 0.2; 
            } else if (vowelMix < -0.4) {
                // E/I sound - use Smile
                targetSmile = normalizedVol * 0.2;
            } else {
                // Neutral/U - use Pucker
                targetPucker = normalizedVol * 0.2;
            }

            // Apply with smoothing (0.2)
            const speed = 0.2;

            lerpMorphTarget("jawOpen", targetJaw, speed);
            lerpMorphTarget("mouthFunnel", targetFunnel, speed);
            lerpMorphTarget("mouthPucker", targetPucker, speed);
            lerpMorphTarget("mouthSmile", targetSmile, speed);
            lerpMorphTarget("mouthSmileLeft", targetSmile, speed);
            lerpMorphTarget("mouthSmileRight", targetSmile, speed);

        } else {
             // Close mouth naturally
            const closeSpeed = 0.2;
            lerpMorphTarget("jawOpen", 0, closeSpeed);
            lerpMorphTarget("mouthFunnel", 0, closeSpeed);
            lerpMorphTarget("mouthPucker", 0, closeSpeed);
            lerpMorphTarget("mouthSmile", 0, closeSpeed);
            lerpMorphTarget("mouthSmileLeft", 0, closeSpeed);
            lerpMorphTarget("mouthSmileRight", 0, closeSpeed);
        }

    } else {
      // Not Speaking: Return to neutral
      const closeSpeed = 0.15;
      lerpMorphTarget("jawOpen", 0, closeSpeed);
      lerpMorphTarget("mouthFunnel", 0, closeSpeed);
      lerpMorphTarget("mouthPucker", 0, closeSpeed);
      lerpMorphTarget("mouthSmile", 0, closeSpeed);
      lerpMorphTarget("mouthSmileLeft", 0, closeSpeed);
      lerpMorphTarget("mouthSmileRight", 0, closeSpeed);
    }
  });

  // --- Blink Timer ---
  useEffect(() => {
    let blinkTimeout: any;
    const nextBlink = () => {
      blinkTimeout = setTimeout(() => {
        setBlink(true);
        setTimeout(() => {
          setBlink(false);
          nextBlink();
        }, 200);
      }, THREE.MathUtils.randInt(1000, 5000));
    };
    nextBlink();
    return () => clearTimeout(blinkTimeout);
  }, []);

  return (
    <group ref={group} dispose={null}>
      <primitive object={nodes.Hips} />
      <skinnedMesh
        name="Wolf3D_Body"
        geometry={nodes.Wolf3D_Body.geometry}
        material={materials.Wolf3D_Body}
        skeleton={nodes.Wolf3D_Body.skeleton}
      />
      <skinnedMesh
        name="Wolf3D_Outfit_Bottom"
        geometry={nodes.Wolf3D_Outfit_Bottom.geometry}
        material={materials.Wolf3D_Outfit_Bottom}
        skeleton={nodes.Wolf3D_Outfit_Bottom.skeleton}
      />
      <skinnedMesh
        name="Wolf3D_Outfit_Footwear"
        geometry={nodes.Wolf3D_Outfit_Footwear.geometry}
        material={materials.Wolf3D_Outfit_Footwear}
        skeleton={nodes.Wolf3D_Outfit_Footwear.skeleton}
      />
      <skinnedMesh
        name="Wolf3D_Outfit_Top"
        geometry={nodes.Wolf3D_Outfit_Top.geometry}
        material={materials.Wolf3D_Outfit_Top}
        skeleton={nodes.Wolf3D_Outfit_Top.skeleton}
      />
      <skinnedMesh
        name="Wolf3D_Hair"
        geometry={nodes.Wolf3D_Hair.geometry}
        material={materials.Wolf3D_Hair}
        skeleton={nodes.Wolf3D_Hair.skeleton}
      />
      <skinnedMesh
        name="EyeLeft"
        geometry={nodes.EyeLeft.geometry}
        material={materials.Wolf3D_Eye}
        skeleton={nodes.EyeLeft.skeleton}
        morphTargetDictionary={nodes.EyeLeft.morphTargetDictionary}
        morphTargetInfluences={nodes.EyeLeft.morphTargetInfluences}
      />
      <skinnedMesh
        name="EyeRight"
        geometry={nodes.EyeRight.geometry}
        material={materials.Wolf3D_Eye}
        skeleton={nodes.EyeRight.skeleton}
        morphTargetDictionary={nodes.EyeRight.morphTargetDictionary}
        morphTargetInfluences={nodes.EyeRight.morphTargetInfluences}
      />
      <skinnedMesh
        name="Wolf3D_Head"
        geometry={nodes.Wolf3D_Head.geometry}
        material={materials.Wolf3D_Skin}
        skeleton={nodes.Wolf3D_Head.skeleton}
        morphTargetDictionary={nodes.Wolf3D_Head.morphTargetDictionary}
        morphTargetInfluences={nodes.Wolf3D_Head.morphTargetInfluences}
      />
      <skinnedMesh
        name="Wolf3D_Teeth"
        geometry={nodes.Wolf3D_Teeth.geometry}
        material={materials.Wolf3D_Teeth}
        skeleton={nodes.Wolf3D_Teeth.skeleton}
        morphTargetDictionary={nodes.Wolf3D_Teeth.morphTargetDictionary}
        morphTargetInfluences={nodes.Wolf3D_Teeth.morphTargetInfluences}
      />
    </group>
  );
}
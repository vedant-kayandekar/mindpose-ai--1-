import React, { Suspense, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Environment, ContactShadows, OrbitControls } from '@react-three/drei';
import { Avatar } from './Avatar';
import * as THREE from 'three';

// Add missing type definitions for R3F elements
declare global {
  namespace JSX {
    interface IntrinsicElements {
      ambientLight: any;
      directionalLight: any;
      group: any;
    }
  }
}

interface YogaCanvasProps {
  isSpeaking: boolean;
  currentAnimation?: string;
  currentExpression?: string;
  audioAnalyser?: AnalyserNode | null;
}

// Camera Rig to handle responsive scaling and positioning
const CameraRig = () => {
  const { camera, size } = useThree();
  
  useEffect(() => {
    const aspect = size.width / size.height;
    
    // Default target: Avatar's upper body/face (Avatar is at [0, -1.6, 0])
    // Head is approx at 0,0,0
    const target = new THREE.Vector3(0, 0.1, 0);
    
    if (aspect < 1) {
       // Mobile (Portrait)
       // Position closer to fill width
       camera.position.set(0, 0, 2.0);
    } else {
       // Desktop (Landscape)
       // Position slightly closer but adjusted for wider view
       camera.position.set(0, 0.1, 1.4); 
    }
    
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }, [size, camera]);

  return null;
};

export const YogaCanvas: React.FC<YogaCanvasProps> = ({ 
  isSpeaking, 
  currentAnimation = "Idle", 
  currentExpression = "default",
  audioAnalyser
}) => {
  return (
    <div className="w-full h-full rounded-none bg-transparent">
      <Canvas camera={{ fov: 40 }}>
        <CameraRig />
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 5, 5]} intensity={0.8} />
        <directionalLight position={[-5, 5, -5]} intensity={0.4} color="#e0f2fe" />
        
        <Suspense fallback={null}>
            {/* Positioned so head is near 0,0,0 */}
            <group position={[0, -1.55, 0]}>
                <Avatar 
                    isSpeaking={isSpeaking} 
                    animation={currentAnimation} 
                    facialExpression={currentExpression}
                    audioAnalyser={audioAnalyser}
                />
            </group>
            <Environment preset="city" />
        </Suspense>

        <ContactShadows position={[0, -1.55, 0]} opacity={0.4} scale={10} blur={2.5} far={4.5} />
        
        {/* Restricted controls to keep focus on the avatar */}
        <OrbitControls 
            enableZoom={false} 
            enablePan={false} 
            minPolarAngle={Math.PI / 2.5} 
            maxPolarAngle={Math.PI / 1.9}
            minAzimuthAngle={-Math.PI / 6}
            maxAzimuthAngle={Math.PI / 6}
            target={[0, 0, 0]} // Orbit around the head area
        />
      </Canvas>
    </div>
  );
};
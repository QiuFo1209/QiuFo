/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Grid, Float, Environment, Edges, Text } from '@react-three/drei';
import * as THREE from 'three';
import { 
  Activity, 
  Settings, 
  Info, 
  MousePointer2, 
  Zap, 
  ArrowDown, 
  RotateCw, 
  MoveRight, 
  AlertCircle,
  BarChart3,
  Waves,
  Shield,
  Box,
  Terminal,
  Cpu,
  Crosshair,
  Layers
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// --- Utilities ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Constants ---
const MATERIALS = {
  ABS: { name: 'ABS 聚碳酸酯', modulus: 2.3, metalness: 0.1, roughness: 0.5, color: '#f8fafc' },
  PC: { name: '純聚碳酸酯', modulus: 2.6, metalness: 0.1, roughness: 0.2, color: '#93c5fd' },
  MAGNESIUM: { name: '鎂合金 AZ31B', modulus: 45, metalness: 0.9, roughness: 0.3, color: '#94a3b8' },
  CARBON: { name: '石墨烯/碳纖維', modulus: 150, metalness: 0.2, roughness: 0.8, color: '#0f172a' },
};

type ForceType = 'FORCE' | 'GRAVITY' | 'PRESSURE' | 'CENTRIFUGAL' | 'CENTRIPETAL' | 'FRICTION';

const FORCES: Record<ForceType, { name: string; icon: React.ReactNode; description: string }> = {
  FORCE: { name: '正向力', icon: <MousePointer2 className="w-4 h-4" />, description: '模擬垂直向下的按壓力' },
  GRAVITY: { name: '重力', icon: <ArrowDown className="w-4 h-4" />, description: '系統全域重力負載' },
  PRESSURE: { name: '表面壓力', icon: <Waves className="w-4 h-4" />, description: '均勻分佈於表面的負載' },
  CENTRIFUGAL: { name: '離心力', icon: <RotateCw className="w-4 h-4" />, description: '高速圓周運動產生的外向力' },
  CENTRIPETAL: { name: '向心力', icon: <Crosshair className="w-4 h-4" />, description: '朝向內部的結構應力' },
  FRICTION: { name: '摩擦力', icon: <MoveRight className="w-4 h-4" />, description: '表面切向切應力' },
};

// --- Physics & Arrow Helpers ---

const PhysicsArrows = ({ type, force }: { type: ForceType, force: number }) => {
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (!groupRef.current) return;
    const group = groupRef.current;
    group.clear();

    const normalizedForce = force / 50;
    if (normalizedForce <= 0) return;

    const createArrow = (dir: THREE.Vector3, origin: THREE.Vector3, length: number, color: number) => {
      const arrow = new THREE.ArrowHelper(dir.normalize(), origin, length, color, 0.12, 0.06);
      group.add(arrow);
    };

    switch (type) {
      case 'FORCE':
        createArrow(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0.25, 0.6, 0.6), normalizedForce + 0.3, 0xef4444);
        break;
      case 'GRAVITY':
        createArrow(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0.8, 0), normalizedForce + 0.5, 0x3b82f6);
        break;
      case 'PRESSURE':
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2;
          const origin = new THREE.Vector3(Math.cos(angle) * 0.6, 0.5, Math.sin(angle) * 0.7);
          const dir = new THREE.Vector3().copy(origin).negate().normalize();
          createArrow(dir, origin, 0.3, 0x10b981);
        }
        break;
      case 'CENTRIFUGAL':
        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2;
          createArrow(new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)), new THREE.Vector3(Math.cos(angle)*0.2, 0.2, Math.sin(angle)*0.2), 0.4 * normalizedForce, 0xf59e0b);
        }
        break;
      case 'CENTRIPETAL':
        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2;
          createArrow(new THREE.Vector3(-Math.cos(angle), 0, -Math.sin(angle)), new THREE.Vector3(Math.cos(angle)*0.8, 0.2, Math.sin(angle)*0.8), 0.4 * normalizedForce, 0x8b5cf6);
        }
        break;
      case 'FRICTION':
        createArrow(new THREE.Vector3(1, 0, 0), new THREE.Vector3(-0.6, -0.3, 0), normalizedForce + 0.5, 0xf97316);
        break;
    }
  }, [type, force]);

  return <group ref={groupRef} />;
};

// --- Custom Geometry Component ---

const GProSuperlightModel = ({ 
  force, 
  type, 
  material, 
  isHeatmap,
  buttonThickness 
}: { 
  force: number, 
  type: ForceType, 
  material: keyof typeof MATERIALS, 
  isHeatmap: boolean,
  buttonThickness: number
}) => {
  const testButtonRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  
  // 1. Procedural Body Skeleton (Now Semi-Transparent Surface)
  const bodyGeo = useMemo(() => {
    const geo = new THREE.SphereGeometry(1, 48, 48);
    const pos = geo.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      let x = pos[i], y = pos[i+1], z = pos[i+2];
      // Logitech G Pro Shape Scaling
      x *= 0.52; y *= 0.32; z *= 1.05;
      if (z > 0) { 
        y *= (1 - z * 0.45); // Flatter front
        x *= (1 + z * 0.12); // Wider front
      } else { 
        y *= (1 + Math.abs(z) * 0.25); // Palm rest arch
      }
      // Waist narrowing for grip
      const waistFactor = Math.abs(z);
      if (waistFactor < 0.4) x *= (0.88 + waistFactor * 0.2);
      
      pos[i] = x; pos[i+1] = y; pos[i+2] = z;
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  // 2. Test Button - High resolution for smooth seating and deformation
  const buttonGeo = useMemo(() => {
    // Thickness height scale
    const h = Math.max(0.005, buttonThickness * 0.05); 
    const geo = new THREE.BoxGeometry(0.38, h, 0.85, 64, 4, 64);
    const pos = geo.attributes.position.array;
    
    // Constants from Body Geometry to ensure perfect flush
    const bodyScaleX = 0.55;
    const bodyScaleY = 0.35;
    const bodyScaleZ = 1.1;
    const bodyShiftY = 0; // Set to 0 to align with bodyGeo's Y origin

    for (let i = 0; i < pos.length; i += 3) {
      let ix = pos[i], iy = pos[i+1], iz = pos[i+2];
      
      // Target placement center for M1: [0.22, 0.62]
      let wx = ix + 0.22;
      let wz = iz + 0.62;
      
      // Ensure wx is slightly away from the split center (0) to maintain the gap
      wx = Math.max(0.015, wx);

      // Boundary check for the shell (ellipsoid section)
      let nz = wz / bodyScaleZ;
      let nx = wx / bodyScaleX;
      let magSq = nx * nx + nz * nz;
      
      // Clip: If vertex is outside the shell footprint, pull it strictly to the boundary
      if (magSq > 0.98) {
        const factor = Math.sqrt(0.98 / magSq);
        wx *= factor;
        wz *= factor;
        nz = wz / bodyScaleZ;
        nx = wx / bodyScaleX;
      }

      // Re-calculate surface height using the exact bodyGeo formula
      let surfY = Math.sqrt(Math.max(0, 1 - nx*nx - nz*nz));
      surfY *= bodyScaleY;
      
      // Apply exact tapering matching bodyGeo
      if (nz > 0) { 
        surfY *= (1 - nz * 0.5); 
      } else { 
        surfY *= (1 + Math.abs(nz) * 0.3); 
      }

      const targetY = surfY + bodyShiftY;

      // Map the box height: iy = h/2 (top) becomes exactly targetY
      pos[i+1] = targetY + (iy - h/2);
      
      // Baked world position (X and Z)
      pos[i] = wx;
      pos[i+2] = wz;
    }
    geo.computeVertexNormals();
    return geo;
  }, [buttonThickness]);

  // 3. Central Split Line - Conforming to surface
  const splitGeo = useMemo(() => {
    const width = 0.006;
    const height = 0.03; 
    const length = 0.6; 
    const geo = new THREE.BoxGeometry(width, height, length, 1, 1, 128);
    const pos = geo.attributes.position.array;
    
    const bodyScaleY = 0.35;
    const bodyScaleZ = 1.1;

    for (let i = 0; i < pos.length; i += 3) {
      let ix = pos[i], iy = pos[i+1], iz = pos[i+2];
      const wz = iz + 0.6; 
      const nz = wz / bodyScaleZ;
      
      let surfY = Math.sqrt(Math.max(0, 1 - Math.pow(nz, 2)));
      surfY *= bodyScaleY;
      if (nz > 0) { 
        surfY *= (1 - nz * 0.5); 
      } else { 
        surfY *= (1 + Math.abs(nz) * 0.3); 
      }
      pos[i+1] = surfY + (iy - height/2);
      pos[i+2] = wz;
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const initialButtonPos = useMemo(() => buttonGeo.attributes.position.array.slice(), [buttonGeo]);

  useFrame(() => {
    if (!testButtonRef.current) return;
    const positions = testButtonRef.current.geometry.attributes.position.array;
    const matModulus = MATERIALS[material].modulus;
    // Strength scales with force and inversely with modulus/thickness
    const effectiveThickness = Math.max(0.1, buttonThickness);
    const strength = force / (matModulus * (25 + effectiveThickness * 15)); 
    
    for (let i = 0; i < positions.length; i += 3) {
      let ix = initialButtonPos[i], iy = initialButtonPos[i + 1], iz = initialButtonPos[i + 2];
      
      let dx = 0, dy = 0, dz = 0;

      switch (type) {
        case 'FORCE': {
          // Center force on M1 area
          const dist = Math.sqrt((ix - 0.22)**2 + (iz - 0.62)**2);
          const influence = Math.max(0, 1 - dist / 0.45);
          dy = -strength * (influence ** 2) * 8;
          break;
        }
        case 'GRAVITY': {
          dy = -strength * 4; 
          break;
        }
        case 'PRESSURE': {
          dy = -strength * 2.5;
          dz = strength * 0.4;
          break;
        }
        case 'CENTRIFUGAL': {
          const distFromAxis = Math.sqrt(ix**2 + iz**2);
          const dirX = ix / (distFromAxis + 0.01);
          const dirZ = iz / (distFromAxis + 0.01);
          dx = dirX * strength * 2.5;
          dz = dirZ * strength * 2.5;
          break;
        }
        case 'CENTRIPETAL': {
          const distFromAxis = Math.sqrt(ix**2 + iz**2);
          const dirX = -ix / (distFromAxis + 0.01);
          const dirZ = -iz / (distFromAxis + 0.01);
          dx = dirX * strength * 2.5;
          dz = dirZ * strength * 2.5;
          break;
        }
        case 'FRICTION': {
          const relY = Math.max(0, iy - (-0.1)); 
          dx = relY * strength * 15;
          break;
        }
      }

      positions[i] = ix + dx;
      positions[i + 1] = iy + dy;
      positions[i + 2] = iz + dz;
    }
    testButtonRef.current.geometry.attributes.position.needsUpdate = true;
    testButtonRef.current.geometry.computeVertexNormals();
  });

  const matProps = MATERIALS[material];
  
  const stressIntensity = useMemo(() => {
    const normalizedStress = force / (matProps.modulus * 1.5);
    return Math.min(normalizedStress / 10, 1);
  }, [force, matProps.modulus]);

  const heatmapColor = useMemo(() => {
    const col = new THREE.Color().setHSL(0.6 * (1 - stressIntensity), 1, 0.5);
    return col;
  }, [stressIntensity]);

  return (
    <group position={[0, 0, 0]}>
      {/* 1. Main Body - Soft Semi-Transparent Shell */}
      <mesh geometry={bodyGeo}>
        <meshStandardMaterial 
          transparent 
          opacity={0.12} 
          color="#94a3b8" 
          metalness={0.2}
          roughness={0.3}
        />
      </mesh>

      {/* 2. Test Part (M1 Button) - Seated Flush */}
      <mesh ref={testButtonRef} geometry={buttonGeo} position={[0, 0, 0]}>
        <meshPhysicalMaterial 
          color={isHeatmap ? heatmapColor : matProps.color}
          metalness={isHeatmap ? 0 : matProps.metalness}
          roughness={isHeatmap ? 0 : matProps.roughness}
          emissive={isHeatmap ? heatmapColor : '#000000'}
          emissiveIntensity={isHeatmap ? (0.3 + stressIntensity * 0.7) : 0}
          clearcoat={isHeatmap ? 0 : 1.0}
          clearcoatRoughness={0.1}
          reflectivity={isHeatmap ? 0 : 1.0}
        />
        <Text
          position={[0.22, 0.4, 0.62]}
          fontSize={0.05}
          color="#475569"
          anchorY="bottom"
        >
          M1 Component ({buttonThickness}mm)
        </Text>
      </mesh>

      {/* 3. Engineering Details (Seated within Shell) */}
      <group>
        {/* Central Split separator - Seated flush with curved profile */}
        <mesh geometry={splitGeo} position={[0, 0, 0]}>
          <meshBasicMaterial color="#94a3b8" transparent opacity={0.8} />
        </mesh>
        
        {/* Scroll wheel - Half exposed */}
        <mesh position={[0, 0.19, 0.65]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.12, 0.12, 0.08, 32]} />
          <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.4} />
        </mesh>

        {/* Base Skates */}
        <group position={[0, -0.32, 0]}>
          <mesh position={[0, 0, 0.75]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.28, 0.3, 32, 1, 0, Math.PI]} />
            <meshBasicMaterial color="#cbd5e1" transparent opacity={0.4} />
          </mesh>
          <mesh position={[0, 0, -0.6]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.3, 0.32, 32]} />
            <meshBasicMaterial color="#cbd5e1" transparent opacity={0.4} />
          </mesh>
          <mesh position={[0, 0.01, -0.35]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.18, 32]} />
            <meshBasicMaterial color="#cbd5e1" wireframe opacity={0.2} transparent />
          </mesh>
        </group>
      </group>

      <PhysicsArrows type={type} force={force} />
    </group>
  );
};

// --- Added View Controller ---
const SceneController = () => {
  const { camera } = useThree();
  const controlsRef = useRef<any>(null);

  useEffect(() => {
    camera.lookAt(0, 0, 0);
  }, [camera]);

  return (
    <>
      <OrbitControls 
        ref={controlsRef}
        enableDamping 
        dampingFactor={0.1} 
        target={[0, 0, 0]}
        makeDefault 
      />
    </>
  );
};

// --- UI Components ---

const StatCard = ({ title, value, unit, condition, stress }: any) => {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-slate-950 rounded-2xl p-5 text-white shadow-2xl border border-slate-800"
    >
      <div className="flex items-center justify-between mb-4">
        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{title}</span>
        <div className={cn(
          "w-2 h-2 rounded-full",
          condition === '注意' ? "bg-amber-500" : (condition === '危險' ? "bg-rose-500 animate-pulse" : "bg-emerald-500")
        )}></div>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-4xl font-light tracking-tighter tabular-nums">{value.toFixed(3)}</span>
        <span className="text-lg text-slate-500">{unit}</span>
      </div>
      <div className="mt-4 pt-4 border-t border-slate-900 flex justify-between">
        <div className="flex flex-col">
          <span className="text-[10px] text-slate-500 uppercase font-black">受力強度</span>
          <span className="text-sm font-bold text-slate-300">{stress} MPa</span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-[10px] text-slate-500 uppercase font-black">結構判定</span>
          <span className={cn(
            "text-sm font-black",
            condition === '注意' ? "text-amber-400" : (condition === '危險' ? "text-rose-400" : "text-emerald-400")
          )}>{condition}</span>
        </div>
      </div>
    </motion.div>
  );
};

export default function App() {
  const [force, setForce] = useState(0);
  const [buttonThickness, setButtonThickness] = useState(0);
  const [activeForce, setActiveForce] = useState<ForceType>('FORCE');
  const [material, setMaterial] = useState<keyof typeof MATERIALS>('ABS');
  const [isHeatmap, setIsHeatmap] = useState(true);
  
  const deflectionValue = useMemo(() => {
    // Thickness reduces deflection inversely squared. Use 0.1 as floor to prevent infinity.
    const effectiveThickness = Math.max(0.1, buttonThickness);
    const thicknessFactor = Math.pow(1.2 / effectiveThickness, 2);
    return (force / (MATERIALS[material].modulus * 10)) * 0.15 * thicknessFactor;
  }, [force, material, buttonThickness]);

  return (
    <div className="flex flex-col h-screen w-full bg-[#F4F5F7] text-slate-900 font-sans overflow-hidden">
      {/* Header */}
      <header className="h-16 border-b border-slate-200 bg-white flex items-center justify-between px-8 z-20 shadow-sm shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 bg-slate-900 flex items-center justify-center rounded-md text-white">
            <Layers className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-800 uppercase">
            Mouse Sim <span className="text-sky-600">X2</span> 
            <span className="ml-2 px-2 py-0.5 bg-slate-100 text-[9px] rounded border border-slate-200 uppercase tracking-widest text-slate-500">v3.5.0 • 半透明工程渲染</span>
          </h1>
        </div>
        <div className="flex gap-8 text-[11px] font-black text-slate-400 uppercase tracking-[0.2em]">
          <span className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div> THREE.JS RENDERER ON</span>
          <div className="flex items-center gap-4 border-l border-slate-200 pl-8">
            <span className="text-slate-600">專案：G Pro X Superlight 2</span>
          </div>
        </div>
      </header>

      <main className="flex flex-1 relative overflow-hidden">
        {/* viewport */}
        <div className="flex-1 relative bg-white overflow-hidden">
          <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: 'radial-gradient(#E2E8F0 1.5px, transparent 1.5px)', backgroundSize: '40px 40px', opacity: 0.5 }}></div>

          <Canvas shadows className="w-full h-full">
            <SceneController />
            <PerspectiveCamera makeDefault position={[3, 2.5, 3]} fov={35} />
            <ambientLight intensity={0.6} />
            <pointLight position={[10, 10, 10]} intensity={1.5} />
            <spotLight position={[-5, 10, 5]} intensity={1} />
            
            <Float speed={1.2} rotationIntensity={0.1} floatIntensity={0.1}>
              <GProSuperlightModel 
                force={force} 
                type={activeForce} 
                material={material} 
                isHeatmap={isHeatmap} 
                buttonThickness={buttonThickness}
              />
              {/* Reference Grid on Ground */}
              <mesh position={[0, -0.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[3, 4]} />
                <meshStandardMaterial color="#cbd5e1" wireframe opacity={0.1} transparent />
              </mesh>
            </Float>
            
            <Grid infiniteGrid cellSize={0.5} sectionSize={2.5} sectionColor="#94a3b8" cellColor="#e2e8f0" position={[0,-0.5,0]} />
            
            <Environment preset="city" />

          </Canvas>

          {/* HUD controls */}
          <div className="absolute bottom-8 left-8 flex flex-col gap-4 max-w-xs">
             <AnimatePresence>
               {isHeatmap && (
                 <motion.div 
                   initial={{ opacity: 0, x: -20 }}
                   animate={{ opacity: 1, x: 0 }}
                   exit={{ opacity: 0, x: -20 }}
                   className="bg-white/90 backdrop-blur border border-slate-200 px-5 py-4 rounded-3xl shadow-xl"
                 >
                   <div className="flex flex-col">
                     <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">應力安全係數熱圖 (Safety Factor)</span>
                     <div className="w-64 h-2 bg-gradient-to-r from-blue-500 via-green-500 to-red-500 rounded-full mt-3"></div>
                     <div className="flex justify-between text-[8px] font-black mt-2 text-slate-500 uppercase">
                       <span>穩定 (Normal)</span>
                       <span>臨界 (Yield)</span>
                     </div>
                   </div>
                 </motion.div>
               )}
             </AnimatePresence>
            
            <div className="bg-slate-900 text-white px-4 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest flex items-center gap-3">
               <Crosshair className="w-3 h-3 text-sky-400" /> 半透明工程視圖運作中
            </div>
          </div>
        </div>

        {/* Console Panel */}
        <motion.aside 
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="w-80 border-l border-slate-200 bg-white p-6 flex flex-col gap-8 overflow-y-auto shrink-0 z-10"
        >
          <StatCard 
            title="精準位移監測" 
            value={deflectionValue} 
            unit="mm" 
            stress={(force * (2.3 / buttonThickness)).toFixed(1)}
            condition={deflectionValue > 0.1 ? '危險' : (deflectionValue > 0.06 ? '注意' : '理想')}
          />

          <div className="flex flex-col gap-4">
            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-500" /> 力學模擬模組
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(FORCES).map(([key, value]) => (
                <button
                  key={key}
                  onClick={() => setActiveForce(key as ForceType)}
                  className={cn(
                    "px-3 py-3 rounded-xl border-2 transition-all text-[11px] font-black uppercase",
                    activeForce === key 
                      ? "border-slate-900 bg-slate-900 text-white shadow-xl shadow-slate-900/20" 
                      : "border-slate-100 bg-white text-slate-400 hover:border-slate-200 hover:text-slate-600"
                  )}
                >
                  {value.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4 pt-6 border-t border-slate-100">
            <div className="flex justify-between items-end">
               <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <Terminal className="w-4 h-4 text-sky-500" /> 載荷設定 (N)
              </h3>
              <span className="text-xs font-black text-sky-600 italic">{force.toFixed(1)}</span>
            </div>
            <input 
              type="range" 
              min="0" 
              max="120" 
              step="0.5"
              value={force} 
              onChange={(e) => setForce(Number(e.target.value))}
              className="w-full h-1.5 bg-slate-100 rounded-full appearance-none cursor-pointer accent-slate-900"
            />
          </div>

          <div className="flex flex-col gap-4 pt-6 border-t border-slate-100">
            <div className="flex justify-between items-end">
               <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <Box className="w-4 h-4 text-sky-500" /> 按鍵厚度 (mm)
              </h3>
              <span className="text-xs font-black text-sky-600 italic">{buttonThickness.toFixed(1)}</span>
            </div>
            <input 
              type="range" 
              min="0" 
              max="3.0" 
              step="0.1"
              value={buttonThickness} 
              onChange={(e) => setButtonThickness(Number(e.target.value))}
              className="w-full h-1.5 bg-slate-100 rounded-full appearance-none cursor-pointer accent-slate-900"
            />
          </div>

          <div className="flex flex-col gap-4 pt-6 border-t border-slate-100">
            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-500" /> 顯示設定 & 材質
            </h3>
            
            {/* Heatmap Toggle Switch */}
            <div 
              onClick={() => setIsHeatmap(!isHeatmap)}
              className="flex items-center justify-between p-4 bg-slate-50 border border-slate-100 rounded-2xl cursor-pointer hover:bg-slate-100 transition-all"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-black text-slate-700 uppercase tracking-tight">應力安全熱圖</span>
                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">Heatmap Overlay</span>
              </div>
              <div className={cn(
                "w-11 h-6 rounded-full relative transition-all duration-300",
                isHeatmap ? "bg-sky-600 shadow-[0_0_12px_rgba(2,132,199,0.3)]" : "bg-slate-200"
              )}>
                <div className={cn(
                  "absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-300 shadow-sm",
                  isHeatmap ? "left-6" : "left-1"
                )} />
              </div>
            </div>

            <select 
              value={material}
              onChange={(e) => setMaterial(e.target.value as any)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-4 text-xs font-black text-slate-700 outline-none cursor-pointer hover:bg-slate-100 transition-colors"
            >
              <option value="ABS">ABS 工程塑料</option>
              <option value="MAGNESIUM">鎂合金輕量化 (AZ31B)</option>
              <option value="CARBON">強化碳纖維</option>
              <option value="PC">純聚碳酸酯</option>
            </select>
          </div>
          <div className="flex flex-col gap-4 pt-6 border-t border-slate-100">
            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
              <Info className="w-4 h-4 text-sky-500" /> 測驗結果說明
            </h3>
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 flex flex-col gap-3">
              <p className="text-[11px] leading-relaxed text-slate-600 font-medium">
                {deflectionValue < 0.05 
                  ? "✨ 結構非常紮實，按下去的感覺很硬朗，是非常理想的狀態。" 
                  : deflectionValue < 0.1 
                    ? "⚖️ 結構帶有一點彈性，用起來手感會稍微柔和一些。" 
                    : "⚠️ 結構變形比較明顯，按下去可能會覺得有點「肉肉的」，或是感覺不太穩定。"}
              </p>
              <div className="h-px bg-slate-200/50 w-full" />
              <p className="text-[11px] leading-relaxed text-slate-600 font-medium">
                {isHeatmap ? (
                  force < 40 
                    ? "🔹 目前受力很小，零件非常安全。 (藍色代表很放鬆)" 
                    : force < 80
                      ? "🔸 受力適中，這是一般正常點擊的範圍。 (綠色代表剛剛好)"
                      : "🔥 注意！受力已經很大了，快接近材料的極限了。 (紅色代表亞歷山大)"
                ) : (
                  "您可以開啟「應力熱圖」來觀察哪個地方壓力最大。"
                )}
              </p>
            </div>
          </div>
        </motion.aside>
      </main>


      {/* Footer bar */}
      <footer className="h-12 bg-white border-t border-slate-200 flex items-center justify-between px-8 text-[10px] font-black text-slate-400 shrink-0 uppercase tracking-widest z-20">
        <div className="flex gap-10 items-center">
          <span className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-500"></div> 引擎狀態：穩定加速中</span>
          <span className="hidden sm:inline">模型版本: v3.4.0 EDGE_GEOM</span>
        </div>
        <div className="flex items-center gap-6">
          <div 
            onClick={() => setIsHeatmap(!isHeatmap)}
            className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition-colors group"
          >
            <div className={cn("w-4 h-4 rounded-md border-2 transition-all", isHeatmap ? "bg-slate-950 border-slate-950 shadow-lg" : "bg-white border-slate-200 group-hover:border-slate-400")}></div>
            安全係數熱圖顯示
          </div>
          <span>UTC: 2026.04.23</span>
        </div>
      </footer>
    </div>
  );
}

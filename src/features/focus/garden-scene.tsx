"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { buildSkeleton, leafScale, placeSkeleton, smooth, type Species } from "./tree-model";

const GRASS = "#8DC63F";
const GRASS_DARK = "#6FA52E";
const SOIL = "#8A5A3B";
const SOIL_DARK = "#6B4329";
const STEM = new THREE.Color("#7CB342");
const BARK = new THREE.Color("#6E4A2F");
const LEAF: Record<Species, string> = { oak: "#5E9E2E", sakura: "#7FB04A", spruce: "#2F6B3A" };

/** Small irregular plot outline (deterministic), so the soil reads as a natural piece of ground. */
function plotShape() {
  const shape = new THREE.Shape();
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1.55 + Math.sin(a * 3 + 0.6) * 0.07 + Math.sin(a * 5 + 1.3) * 0.04;
    const x = Math.cos(a) * r * 1.08;
    const y = Math.sin(a) * r * 0.92;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return shape;
}

function makeBlades() {
  const out: { p: THREE.Vector3; s: number; r: number; dark: boolean }[] = [];
  const state = { seed: 11 };
  const rand = () => (state.seed = (state.seed * 16807) % 2147483647) / 2147483647;
  while (out.length < 420) {
    const x = (rand() * 2 - 1) * 1.6, z = (rand() * 2 - 1) * 1.4;
    if ((x / 1.6) ** 2 + (z / 1.38) ** 2 > 0.92 || Math.hypot(x, z) < 0.28) continue;
    out.push({ p: new THREE.Vector3(x, 0.12, z), s: 0.06 + rand() * 0.07, r: rand() * Math.PI, dark: rand() < 0.35 });
  }
  return out;
}

function Plot({ holeOpen }: { holeOpen: number }) {
  const shape = useMemo(() => plotShape(), []);
  const soil = useMemo(() => new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 48 }), [shape]);
  const turf = useMemo(() => new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.06, bevelSegments: 3, curveSegments: 48 }), [shape]);
  // Grass blades planted on the top surface only.
  const blades = useMemo(() => makeBlades(), []);
  const bladeRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    {
      const m = bladeRef.current;
      if (!m) return;
      const o = new THREE.Object3D();
      blades.forEach((b, i) => {
        o.position.copy(b.p).add(new THREE.Vector3(0, b.s / 2, 0));
        o.rotation.set(Math.sin(i * 1.7) * 0.15, b.r, Math.cos(i * 2.3) * 0.15);
        o.scale.set(1, b.s / 0.1, 1);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        m.setColorAt(i, new THREE.Color(b.dark ? GRASS_DARK : GRASS));
      });
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [blades]);
  return (
    <group>
      <mesh geometry={soil} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={SOIL} roughness={1} />
      </mesh>
      <mesh geometry={soil} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.18, 0]} scale={[0.985, 0.985, 0.5]}>
        <meshStandardMaterial color={SOIL_DARK} roughness={1} />
      </mesh>
      <mesh geometry={turf} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.12, 0]} receiveShadow>
        <meshStandardMaterial color={GRASS} roughness={0.9} />
      </mesh>
      <instancedMesh ref={bladeRef} args={[undefined, undefined, blades.length]} castShadow>
        <coneGeometry args={[0.012, 0.1, 3]} />
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
      {/* Planting spot: a small mound of loose soil, open as a hole during planting. */}
      <mesh position={[0, 0.125, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[0.22, 24]} />
        <meshStandardMaterial color={SOIL} roughness={1} />
      </mesh>
      {holeOpen > 0.01 && (
        <mesh position={[0, 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={holeOpen}>
          <circleGeometry args={[0.11, 20]} />
          <meshStandardMaterial color="#3E2716" roughness={1} />
        </mesh>
      )}
    </group>
  );
}

const up = new THREE.Vector3(0, 1, 0);
// Unit geometries shared by every branch and leaf and sized with `scale`: growth
// steps move and scale meshes instead of rebuilding geometry on the GPU each time.
// Same shapes as before: a cylinder scaled by (r, len, r) equals args [0.72r, r, len].
const BRANCH_GEO = new THREE.CylinderGeometry(0.72, 1, 1, 7);
const NEEDLE_GEO = new THREE.ConeGeometry(0.9, 1.6, 6);
const LEAF_GEO = new THREE.SphereGeometry(1, 10, 8);

function Tree({ species, growth }: { species: Species; growth: number }) {
  const skeleton = useMemo(() => buildSkeleton(species), [species]);
  const group = useRef<THREE.Group>(null);
  const shown = useRef(growth);
  const [g, setG] = useState(growth);
  useFrame((state, dt) => {
    // Smoothly interpolate towards the target growth, re-placing geometry in small steps.
    const target = growth;
    const next = shown.current + (target - shown.current) * Math.min(1, dt * 1.8);
    shown.current = Math.abs(target - next) < 0.0005 ? target : next;
    if (Math.abs(shown.current - g) > 0.003 || (shown.current === target && g !== target)) setG(shown.current);
    if (group.current) {
      const t = state.clock.elapsedTime;
      group.current.rotation.z = Math.sin(t * 0.9) * 0.012 * (0.4 + g);
      group.current.rotation.x = Math.sin(t * 0.7 + 1) * 0.008 * (0.4 + g);
    }
  });
  const placed = useMemo(() => placeSkeleton(skeleton, g), [skeleton, g]);
  const leafColor = useMemo(() => new THREE.Color(LEAF[species]), [species]);
  return (
    <group ref={group} position={[0, 0.13, 0]}>
      {placed.map((p, i) => {
        if (!p.visible) return null;
        const s = new THREE.Vector3(...p.start), e = new THREE.Vector3(...p.end);
        const len = s.distanceTo(e);
        const mid = s.clone().add(e).multiplyScalar(0.5);
        const q = new THREE.Quaternion().setFromUnitVectors(up, e.clone().sub(s).normalize());
        const color = STEM.clone().lerp(BARK, p.woody);
        return (
          <mesh key={i} position={mid} quaternion={q} scale={[p.radius, len, p.radius]} geometry={BRANCH_GEO} castShadow>
            <meshStandardMaterial color={color} roughness={0.85} />
          </mesh>
        );
      })}
      {skeleton.leaves.map((l, i) => {
        const sc = leafScale(l, g);
        if (sc < 0.02) return null;
        const b = placed[l.branch];
        if (!b?.visible) return null;
        const pos = new THREE.Vector3(...b.start).lerp(new THREE.Vector3(...b.end), l.at);
        const dir = new THREE.Vector3(...l.dir);
        const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
        const size = l.size * sc * (l.kind === "cotyledon" ? 1 : 0.7 + 0.3 * smooth(0.3, 1, g));
        if (l.kind === "needle")
          return (
            <mesh key={`l${i}`} position={pos} quaternion={q} scale={size} geometry={NEEDLE_GEO} castShadow>
              <meshStandardMaterial color={leafColor} roughness={0.8} />
            </mesh>
          );
        return (
          <mesh key={`l${i}`} position={pos.clone().add(dir.multiplyScalar(size * 0.6))} quaternion={q} scale={[size, size * (l.kind === "cotyledon" ? 0.45 : 0.75), size * 1.25]} geometry={LEAF_GEO} castShadow>
            <meshStandardMaterial color={l.kind === "blossom" ? "#F4B6C8" : l.kind === "cotyledon" ? "#9CCC65" : leafColor} roughness={0.7} />
          </mesh>
        );
      })}
    </group>
  );
}

/** Planting intro: seed drops into the hole, soil closes, sprout appears (about 4 s). */
function Planting({ onDone, species }: { onDone: () => void; species: Species }) {
  const t0 = useRef<number | null>(null);
  const seed = useRef<THREE.Mesh>(null);
  const [phase, setPhase] = useState({ hole: 1, sprout: 0, particles: 0 });
  const done = useRef(false);
  useFrame((state) => {
    t0.current ??= state.clock.elapsedTime;
    const t = state.clock.elapsedTime - t0.current;
    if (seed.current) {
      const fall = smooth(0.3, 1.3, t);
      seed.current.position.y = 1.6 - fall * 1.5;
      seed.current.visible = t < 1.45;
      seed.current.rotation.z = t * 3;
    }
    const next = { hole: 1 - smooth(1.4, 2.0, t), particles: t > 1.25 && t < 2.1 ? 1 - smooth(1.25, 2.1, t) : 0, sprout: smooth(2.1, 3.6, t) * 0.03 };
    if (Math.abs(next.hole - phase.hole) > 0.02 || Math.abs(next.sprout - phase.sprout) > 0.001 || Math.abs(next.particles - phase.particles) > 0.03) setPhase(next);
    if (t > 4.2 && !done.current) {
      done.current = true;
      onDone();
    }
  });
  return (
    <group>
      <Plot holeOpen={phase.hole} />
      <mesh ref={seed} position={[0, 1.6, 0]} castShadow>
        <sphereGeometry args={[0.05, 12, 10]} />
        <meshStandardMaterial color="#A0703F" />
      </mesh>
      {phase.particles > 0 && [0, 1, 2, 3, 4, 5, 6].map((i) => {
        const a = (i / 7) * Math.PI * 2;
        const r = 0.08 + (1 - phase.particles) * 0.18;
        return (
          <mesh key={i} position={[Math.cos(a) * r, 0.16 + phase.particles * 0.12 * Math.sin(i), Math.sin(a) * r]}>
            <sphereGeometry args={[0.022, 6, 5]} />
            <meshStandardMaterial color={SOIL} />
          </mesh>
        );
      })}
      {phase.sprout > 0 && <Tree species={species} growth={phase.sprout} />}
    </group>
  );
}

export function GardenScene({ species, growth, planting, onPlanted, compact }: { species: Species; growth: number | null; planting?: boolean; onPlanted?: () => void; compact?: boolean }) {
  return (
    <Canvas
      shadows="percentage"
      orthographic
      dpr={[1, 2]}
      frameloop={compact ? "demand" : "always"}
      camera={{ position: [5, 4.2, 5], zoom: compact ? 40 : 95, near: 0.1, far: 100 }}
      onCreated={({ camera }) => camera.lookAt(0, compact ? 0.9 : 0.75, 0)}
      gl={{ antialias: true, alpha: true }}
      aria-hidden
    >
      <ambientLight intensity={0.75} />
      <hemisphereLight args={["#ffffff", "#c9dbb4", 0.6]} />
      <directionalLight position={[3, 6, 2]} intensity={1.5} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={3} shadow-camera-bottom={-3} />
      {planting ? (
        <Planting species={species} onDone={() => onPlanted?.()} />
      ) : (
        <group>
          <Plot holeOpen={0} />
          {growth !== null && <Tree species={species} growth={Math.max(0.03, growth)} />}
        </group>
      )}
      {/* Soft contact shadow under the plot. */}
      <mesh position={[0, -0.62, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[2.2, 40]} />
        <shadowMaterial opacity={0.12} />
      </mesh>
    </Canvas>
  );
}

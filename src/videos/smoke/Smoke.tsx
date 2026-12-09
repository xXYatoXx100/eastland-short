// Minimal R3F smoke test: one red cube, no world, no kit. Proves whether the
// three.js/Remotion canvas path renders at all on this machine/CI runner.
import React, { useEffect } from "react";
import { AbsoluteFill } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

const Cube: React.FC = () => {
  const { scene, camera } = useThree();
  useEffect(() => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial({ color: 0xff2d2d }));
    m.position.set(0, 0, -6);
    scene.add(m);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -6);
  }, [scene, camera]);
  return null;
};

export const Smoke: React.FC = () => (
  <AbsoluteFill style={{ background: "#2244aa" }}>
    <ThreeCanvas width={1080} height={1920} camera={{ fov: 50, position: [0, 0, 0] }}>
      <Cube />
    </ThreeCanvas>
  </AbsoluteFill>
);
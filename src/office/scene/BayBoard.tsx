// The name board of a reserved bay in the car park: a short post with a plate that carries a surname, built like the P sign at the way in (Parking.tsx). It stands on y=0 at its own origin and its plate looks toward +x; the caller turns it with rotation.y.

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { type Materials } from './materials';

/** The plate is this wide and high, and the post this high to its top. */
const PLATE_W = 0.55;
const PLATE_H = 0.2;
const PLATE_THICK = 0.03;
const POST_H = 0.6;
const PLATE_Y = POST_H - PLATE_H / 2;

/** The name on a light plate in dark ink, as a small texture (flat colours, no gradient). */
function plateTexture(name: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#f1efe8';
    g.fillRect(0, 0, canvas.width, canvas.height);
    // A thin border, like the P sign's plate.
    g.strokeStyle = '#2b3a4a';
    g.lineWidth = 4;
    g.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    // The name, shrunk to fit when it is long.
    const text = name.trim().slice(0, 14);
    let size = 56;
    g.font = `bold ${size}px sans-serif`;
    const room = canvas.width - 28;
    const width = g.measureText(text).width;
    if (width > room) {
      size = Math.max(16, Math.floor((size * room) / width));
      g.font = `bold ${size}px sans-serif`;
    }
    g.fillStyle = '#1d2733';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, canvas.width / 2, canvas.height / 2 + 3);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function BayBoard({ name, materials }: { name: string; materials: Materials }) {
  const texture = useMemo(() => plateTexture(name), [name]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group>
      {/* The post. */}
      <mesh position={[0, (POST_H - 0.05) / 2, 0]} material={materials.metalMid}>
        <boxGeometry args={[0.05, POST_H - 0.05, 0.05]} />
      </mesh>
      {/* The plate: a thin frame, and the name on its face, which looks toward +x. */}
      <mesh position={[0.04, PLATE_Y, 0]} material={materials.metalDark}>
        <boxGeometry args={[PLATE_THICK, PLATE_H, PLATE_W]} />
      </mesh>
      <mesh position={[0.04 + PLATE_THICK / 2 + 0.001, PLATE_Y, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[PLATE_W - 0.04, PLATE_H - 0.04]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}

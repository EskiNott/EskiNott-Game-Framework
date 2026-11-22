import { Canvas, useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import type { Mesh } from 'three';

function DemoScene({ playing }: { playing: boolean }) {
  const model = useRef<Mesh>(null);

  useFrame((_, delta) => {
    if (!playing || !model.current) return;

    model.current.rotation.y += delta * 0.55;
    model.current.rotation.x += delta * 0.23;
  });

  return (
    <>
      <color attach="background" args={['#101820']} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[4, 6, 3]} intensity={3} color="#d5fff1" />
      <directionalLight position={[-4, 1, -4]} intensity={2.5} color="#7b9cff" />
      <gridHelper args={[24, 32, '#40586a', '#253641']} position={[0, -1.7, 0]} />
      <mesh ref={model} rotation={[0.3, 0.15, 0]}>
        <torusKnotGeometry args={[0.95, 0.29, 192, 24]} />
        <meshStandardMaterial color="#67e3b0" metalness={0.28} roughness={0.32} />
      </mesh>
    </>
  );
}

export function App() {
  const [playing, setPlaying] = useState(true);

  return (
    <main className="workspace">
      <header className="toolbar">
        <h1>EskiNott Game Framework</h1>
        <button type="button" onClick={() => setPlaying(!playing)}>
          {playing ? 'Pause rotation' : 'Resume rotation'}
        </button>
      </header>
      <section className="viewport" aria-label="3D demo scene">
        <Canvas
          camera={{ position: [3.6, 2.15, 5.7], fov: 39 }}
          dpr={[1, 2]}
          frameloop={playing ? 'always' : 'demand'}
          fallback={<p className="fallback">This scene requires WebGL.</p>}
        >
          <DemoScene playing={playing} />
        </Canvas>
      </section>
    </main>
  );
}

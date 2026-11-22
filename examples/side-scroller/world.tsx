import { useThree } from '@react-three/fiber';
import type { GameView } from '@eskinott/game-framework/client';
import { useEffect } from 'react';
import { floor, goalX, ledge } from '../../scene';

export function World({ view, finished }: { view?: GameView; finished: boolean }) {
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    camera.position.set(0, 2.5, 10.2);
    camera.lookAt(0, 0.7, 0);
  }, [camera]);

  return <>
    <color attach="background" args={['#10232e']} />
    <ambientLight intensity={1.6} />
    <directionalLight position={[1, 6, 5]} intensity={2} />
    {[floor, ledge].map((box) => <mesh key={box.y} position={[box.x, box.y, box.z]}>
      <boxGeometry args={[box.width, box.height, box.depth]} />
      <meshStandardMaterial color={box === ledge ? '#db9855' : '#447f8a'} roughness={0.75} />
    </mesh>)}
    <mesh position={[goalX + 0.25, 0.75, 0]}>
      <torusGeometry args={[0.52, 0.075, 12, 36]} />
      <meshStandardMaterial color={finished ? '#8cf5ab' : '#f7e68b'} emissive={finished ? '#16672b' : '#5e4618'} />
    </mesh>
    {view?.snapshot.players.map(({ id, position }) => <mesh key={id} position={[position.x, position.y ?? 0.35, position.z]}>
      <sphereGeometry args={[0.35, 24, 16]} />
      <meshStandardMaterial color="#c0f4f1" />
    </mesh>)}
  </>;
}

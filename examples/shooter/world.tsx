import { useThree } from '@react-three/fiber';
import type { GameView } from '@eskinott/game-framework/client';
import { wallHeight } from '@eskinott/game-framework/geometry';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Box3, Ray, Vector3 } from 'three';
import { cameraMode } from '../../camera';
import { divider, eyeHeight, level, lookDirection, target } from '../../scene';

const cameraObstacles = [
  ...level.walls.map(({ center, size }) => new Box3().setFromCenterAndSize(
    new Vector3(center.x, wallHeight / 2, center.z), new Vector3(size.x, wallHeight, size.z),
  )),
  new Box3().setFromCenterAndSize(new Vector3(divider.x, divider.y, divider.z),
    new Vector3(divider.width, divider.height, divider.depth)),
];

export function World({ view, finished }: { view?: GameView; finished: boolean }) {
  const { camera, gl } = useThree();
  const player = view?.snapshot.players.find(({ id }) => id === view.localId);
  const yaw = Number(view?.snapshot.state.yaw ?? 0);
  const pitch = Number(view?.snapshot.state.pitch ?? 0);
  const hits = Number(view?.snapshot.state.hits ?? 0);
  const pendingAim = useRef({ yaw, pitch });

  useLayoutEffect(() => {
    if (!player) return;
    const eye = new Vector3(player.position.x, (player.position.y ?? 0.4) + eyeHeight - 0.4, player.position.z);
    const { x, y, z } = lookDirection(yaw, pitch);
    const forward = new Vector3(x, y, z);
    camera.position.copy(eye);
    if (cameraMode === 'tps') {
      camera.position.addScaledVector(forward, -2.35);
      camera.position.x += 0.65 * Math.cos(yaw);
      camera.position.z += 0.65 * Math.sin(yaw);
      camera.position.y += 0.55;
      const boom = camera.position.clone().sub(eye);
      let distance = boom.length();
      const ray = new Ray(eye, boom.normalize());
      const point = new Vector3();
      for (const obstacle of cameraObstacles) {
        if (ray.intersectBox(obstacle, point)) distance = Math.min(distance, Math.max(0, point.distanceTo(eye) - 0.12));
      }
      camera.position.copy(eye).addScaledVector(boom, distance);
    }
    camera.lookAt(eye.addScaledVector(forward, 8));
  }, [camera, player, yaw, pitch]);

  useEffect(() => {
    const canvas = gl.domElement;
    const click = () => {
      if (document.pointerLockElement === canvas) window.eskinott.dispatch({ type: 'gameplay', action: 'shoot' });
      else void canvas.requestPointerLock().catch(() => {});
    };
    const mousemove = (event: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      const last = pendingAim.current;
      const nextYaw = last.yaw + event.movementX * 0.0025;
      const next = {
        yaw: Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw)),
        pitch: Math.max(-1.2, Math.min(1.2, last.pitch - event.movementY * 0.0025)),
      };
      pendingAim.current = next;
      window.eskinott.dispatch({ type: 'gameplay', action: 'aim', payload: next });
    };
    canvas.addEventListener('click', click);
    document.addEventListener('mousemove', mousemove);
    return () => {
      canvas.removeEventListener('click', click);
      document.removeEventListener('mousemove', mousemove);
    };
  }, [gl]);

  return <>
    <color attach="background" args={['#1b2832']} />
    <ambientLight intensity={1.65} />
    <directionalLight position={[3, 6, 1]} intensity={2.2} />
    <gridHelper args={[14, 14, '#5a7682', '#364c59']} position={[0, 0.01, -1.75]} />
    <mesh position={[0, 0, -1.75]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[10, 10.5]} />
      <meshStandardMaterial color="#293d4b" />
    </mesh>
    {level.walls.map(({ center, size }) => <mesh key={`${center.x}:${center.z}`} position={[center.x, wallHeight / 2, center.z]}>
      <boxGeometry args={[size.x, wallHeight, size.z]} />
      <meshStandardMaterial color="#627f92" />
    </mesh>)}
    <mesh position={[divider.x, divider.y, divider.z]}>
      <boxGeometry args={[divider.width, divider.height, divider.depth]} />
      <meshStandardMaterial color="#9b6e56" />
    </mesh>
    <mesh position={[target.x, target.y, target.z]}>
      <boxGeometry args={[target.width, target.height, target.depth]} />
      <meshStandardMaterial color={finished ? '#81e7a5' : hits ? '#ffc46a' : '#ee795e'} />
    </mesh>
    <mesh position={[target.x, target.y, target.z + target.depth / 2 + 0.005]}>
      <ringGeometry args={[0.16, 0.33, 32]} />
      <meshBasicMaterial color="#fff1d1" />
    </mesh>
    {cameraMode === 'tps' && player && <mesh position={[player.position.x, 0.72, player.position.z]}>
      <capsuleGeometry args={[0.28, 0.84, 8, 16]} />
      <meshStandardMaterial color="#6ed9e5" />
    </mesh>}
  </>;
}

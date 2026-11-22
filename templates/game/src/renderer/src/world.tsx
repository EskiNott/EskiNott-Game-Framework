import type { GameView } from '@eskinott/game-framework/client';
import type { GameState, Point } from '@eskinott/game-framework/game';
import { playerElevation, playerRadius, wallHeight, type InteractionTarget } from '@eskinott/game-framework/geometry';
import { level, presentation } from '../../scene';

const enemyView = presentation as { enemy?(state: GameState): (Point & { health: number }) | undefined };
const targets: readonly InteractionTarget[] = level.targets;

export function World({ view, finished }: { view?: GameView; finished: boolean }) {
  const snapshot = view?.snapshot;
  const enemy = snapshot && enemyView.enemy?.(snapshot.state);
  return (
    <>
      <color attach="background" args={['#101820']} />
      <ambientLight intensity={1.4} />
      <directionalLight position={[3, 5, 2]} intensity={2} />
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[8, 6]} />
        <meshStandardMaterial color="#253943" />
      </mesh>
      {level.walls.map(({ center, size }) => (
        <mesh key={`${center.x}:${center.z}`} position={[center.x, wallHeight / 2, center.z]}>
          <boxGeometry args={[size.x, wallHeight, size.z]} />
          <meshStandardMaterial color="#456778" />
        </mesh>
      ))}
      {targets.map(({ id, position }) => (
        <mesh key={id} position={[position.x, position.y ?? playerElevation, position.z]}>
          <octahedronGeometry args={[0.25]} />
          <meshStandardMaterial color={finished ? '#67e3b0' : '#ffcf69'} />
        </mesh>
      ))}
      {snapshot?.players.map(({ id, position }) => (
        <mesh key={id} position={[position.x, position.y ?? playerElevation, position.z]}>
          <sphereGeometry args={[playerRadius, 24, 16]} />
          <meshStandardMaterial color={id === view?.localId ? '#67e3b0' : '#9ab3ff'} />
        </mesh>
      ))}
      {enemy && enemy.health > 0 && (
        <mesh position={[enemy.x, playerElevation, enemy.z]}>
          <boxGeometry args={[0.55, 0.55, 0.55]} />
          <meshStandardMaterial color="#ef8073" />
        </mesh>
      )}
    </>
  );
}

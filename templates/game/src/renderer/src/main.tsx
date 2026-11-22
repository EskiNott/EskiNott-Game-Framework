import { Canvas } from '@react-three/fiber';
import type { GameView } from '@eskinott/game-framework/client';
import type { GameCommand, GameState, Point } from '@eskinott/game-framework/game';
import { playerElevation, playerRadius, wallHeight } from '@eskinott/game-framework/geometry';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import manifest from '../../../package.json' with { type: 'json' };
import { level, presentation as gamePresentation } from '../../scene';

const presentation: {
  objective: string;
  complete: string;
  finished(state: GameState): boolean;
  attack?: GameCommand;
  enemy?(state: GameState): (Point & { health: number }) | undefined;
} = gamePresentation;

const directions: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

function Game() {
  const [view, setView] = useState<GameView>();
  const current = useRef<GameView>(undefined);
  const [error, setError] = useState('');
  const [saveStatus, setSaveStatus] = useState('');

  useEffect(() => {
    const client = window.eskinott;
    let active = true;
    const update = (value: GameView) => {
      current.current = value;
      setView(value);
    };
    const unsubscribe = client.subscribe(update);
    void client.read().then((value) => {
      if (active && !current.current) update(value);
    }, (reason: unknown) => {
      if (active) setError(String(reason));
    });

    const held = new Set<string>();
    const publishMovement = () => {
      let x = 0;
      let z = 0;
      for (const code of held) {
        x += directions[code][0];
        z += directions[code][1];
      }
      client.dispatch({ type: 'move', direction: { x: Math.sign(x), z: Math.sign(z) } });
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.code === 'KeyE' && !event.repeat) {
        const latest = current.current;
        const player = latest?.snapshot.players.find(({ id }) => id === latest.localId);
        if (player) {
          const distance = (target: typeof level.targets[number]) =>
            Math.hypot(target.position.x - player.position.x, target.position.z - player.position.z);
          const target = [...level.targets].sort((first, second) => distance(first) - distance(second))[0];
          if (target) client.dispatch({ type: 'interact', target: target.id });
        }
      }
      if (event.code === 'KeyF' && !event.repeat && presentation.attack) client.dispatch(presentation.attack);
      if (!Object.hasOwn(directions, event.code)) return;
      event.preventDefault();
      if (held.has(event.code)) return;
      held.add(event.code);
      publishMovement();
    };
    const keyup = (event: KeyboardEvent) => {
      if (held.delete(event.code)) publishMovement();
    };
    const stop = () => {
      if (!held.size) return;
      held.clear();
      publishMovement();
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', stop);
    return () => {
      active = false;
      unsubscribe();
      stop();
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', stop);
    };
  }, []);

  const snapshot = view?.snapshot;
  const finished = snapshot ? presentation.finished(snapshot.state) : false;
  const enemy = snapshot && presentation.enemy?.(snapshot.state);
  const report = (result: Promise<unknown>, onSuccess?: (value: unknown) => string) => {
    void result.then(
      (value) => setSaveStatus(onSuccess?.(value) ?? ''),
      (reason: unknown) => setSaveStatus(String(reason)),
    );
  };
  return (
    <main style={{ display: 'grid', gridTemplateRows: 'auto 1fr', height: '100%' }}>
      <header style={{ padding: '12px 20px' }}>
        <strong>{manifest.build.productName}</strong>
        <p aria-live="polite">{error || (finished ? presentation.complete : presentation.objective)}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {view?.mode === 'offline' && (
            <>
              <button type="button" onClick={() => report(window.eskinott.save(), () => 'Saved')}>Save</button>
              <button type="button" onClick={() => report(window.eskinott.load(), (found) => found ? 'Loaded' : 'No save yet')}>Load</button>
            </>
          )}
          {view?.steam && (
            <>
              {view.mode === 'offline' && (
                <>
                  <button type="button" onClick={() => report(window.eskinott.enableSteam())}>Enable Steam</button>
                  <button type="button" onClick={() => report(window.eskinott.host())}>Host on Steam</button>
                </>
              )}
              {view.mode === 'host' && <button type="button" onClick={() => report(window.eskinott.invite())}>Invite a Steam friend</button>}
              {view.mode !== 'offline' && <button type="button" onClick={() => report(window.eskinott.leave())}>Leave session</button>}
            </>
          )}
          <span role="status">{saveStatus || view?.status}</span>
        </div>
      </header>
      <Canvas camera={{ position: [0, 7, 6], fov: 45 }} fallback={<p>WebGL is required.</p>}>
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
        {level.targets.map(({ id, position }) => (
          <mesh key={id} position={[position.x, 0.4, position.z]}>
            <octahedronGeometry args={[0.25]} />
            <meshStandardMaterial color={finished ? '#67e3b0' : '#ffcf69'} />
          </mesh>
        ))}
        {snapshot?.players.map(({ id, position }) => (
          <mesh key={id} position={[position.x, playerElevation, position.z]}>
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
      </Canvas>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing game root');
createRoot(root).render(<Game />);

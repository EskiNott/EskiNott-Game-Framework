import { trait } from '@eskinott/game-framework/ecs';
import type { GameDefinition } from '@eskinott/game-framework/game';
import { enemyHealth, level, readEnemy, type Enemy } from './scene.ts';

export { presentation } from './scene.ts';

type Progress = { collected: boolean };
type Snapshot = Progress & { enemy: Enemy | null };

const attackRange = 1.2;
const chaseSpeed = 2;
const EnemyPosition = trait({ x: -0.5, z: 0 });
const EnemyHealth = trait({ health: enemyHealth });

function readProgress(value: unknown): Progress | undefined {
  if (value && typeof value === 'object' && 'collected' in value && typeof value.collected === 'boolean') {
    return { collected: value.collected };
  }
}

export const steamAppId: number | undefined = undefined;

export const game: GameDefinition<Progress, Snapshot> = {
  id: 'eskinott-game',
  ...level,
  initialState: () => ({ collected: false }),
  readState: readProgress,
  interact: (state, target) => target === 'token' ? { collected: true } : { ...state },
  gameplay: {
    initialize(world) {
      world.spawn(EnemyPosition, EnemyHealth);
    },
    commands: {
      attack({ world }, player, payload) {
        if (payload !== undefined) return;
        world.query(EnemyPosition, EnemyHealth).updateEach(([position, health]) => {
          if (health.health > 0 && Math.hypot(position.x - player.position.x, position.z - player.position.z) <= attackRange) {
            health.health -= 1;
          }
        });
      },
    },
    step({ world, players, deltaSeconds }) {
      world.query(EnemyPosition, EnemyHealth).updateEach(([position, health]) => {
        if (health.health === 0) return;
        let distance = Infinity;
        let dx = 0;
        let dz = 0;
        for (const player of players) {
          const x = player.position.x - position.x;
          const z = player.position.z - position.z;
          const candidate = Math.hypot(x, z);
          if (candidate < distance) {
            distance = candidate;
            dx = x;
            dz = z;
          }
        }
        if (!Number.isFinite(distance) || distance === 0) return;
        const scale = Math.min(chaseSpeed * deltaSeconds / distance, 1);
        position.x += dx * scale;
        position.z += dz * scale;
      });
    },
  },
  snapshot: {
    write(world, progress) {
      const enemy = world.queryFirst(EnemyPosition, EnemyHealth);
      const position = enemy?.get(EnemyPosition);
      const health = enemy?.get(EnemyHealth);
      return { ...progress, enemy: position && health ? { ...position, ...health } : null };
    },
    read(value) {
      const progress = readProgress(value);
      if (!progress || !value || typeof value !== 'object' || !('enemy' in value)) return;
      const enemy = value.enemy === null ? null : readEnemy(value.enemy);
      if (enemy !== undefined) return { ...progress, enemy };
    },
  },
};

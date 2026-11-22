import Rapier, { type RigidBody, type World as PhysicsWorld } from '@dimforge/rapier3d-compat';
import type { World } from 'koota';
import { playerRadius, type Point } from './geometry.js';

export { Rapier };

export type Vector3 = Readonly<{ x: number; y: number; z: number }>;

export interface PlayerController {
  /** The simulation removes this body and its attached colliders when the player leaves. */
  readonly body: RigidBody;
  step(direction: Point, deltaSeconds: number): void;
  /** Release resources owned by this controller before the simulation removes its body. */
  close?(): void;
}

export interface PlayerSpawn {
  readonly id: string;
  readonly position: Vector3;
  readonly physics: PhysicsWorld;
  readonly world: World;
}

export interface GamePhysics {
  readonly gravity?: Vector3;
  initialize?(physics: PhysicsWorld): void;
  createPlayer?(spawn: PlayerSpawn): PlayerController;
}

export function createPlanarPlayer({ physics, position }: PlayerSpawn): PlayerController {
  const body = physics.createRigidBody(Rapier.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(position.x, position.y, position.z));
  const collider = physics.createCollider(Rapier.ColliderDesc.ball(playerRadius), body);
  const controller = physics.createCharacterController(0.01);
  return {
    body,
    step({ x, z }, deltaSeconds) {
      const speed = 3.6 * deltaSeconds / Math.max(1, Math.hypot(x, z));
      controller.computeColliderMovement(
        collider, { x: x * speed, y: 0, z: z * speed }, Rapier.QueryFilterFlags.ONLY_FIXED,
      );
      const change = controller.computedMovement();
      const current = body.translation();
      body.setNextKinematicTranslation({ x: current.x + change.x, y: current.y, z: current.z + change.z });
    },
    close() { physics.removeCharacterController(controller); },
  };
}

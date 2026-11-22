export const wallHeight = 2;
export const playerRadius = 0.3;
export const playerElevation = 0.4;
export const interactionRange = 0.8;

export type Point = Readonly<{ x: number; z: number }>;
export type Position = Point & Readonly<{ y?: number }>;
export type InteractionTarget = Readonly<{ id: string; position: Position }>;

export function interactionDistance(player: Position, target: Position): number {
  const height = player.y ?? playerElevation;
  return Math.hypot(target.x - player.x, (target.y ?? height) - height, target.z - player.z);
}

export function nearestInteractionTarget(player: Position, targets: readonly InteractionTarget[]): InteractionTarget | undefined {
  let nearest: InteractionTarget | undefined;
  let nearestDistance = Infinity;
  for (const target of targets) {
    const distance = interactionDistance(player, target.position);
    if (distance <= interactionRange && distance < nearestDistance) {
      nearest = target;
      nearestDistance = distance;
    }
  }
  return nearest;
}

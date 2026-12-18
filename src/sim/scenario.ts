import { World } from './world';

/**
 * Starting village: a few houses on one side of the start area and a farm
 * workplace on the other, with no roads. Connecting them is the first task.
 */
export function seedVillage(world: World): void {
  const u = world.grid.unlocked;
  const cx = Math.floor((u.minX + u.maxX) / 2);
  const cz = Math.floor((u.minZ + u.maxZ) / 2);
  const homes = [
    [-5, -4],
    [-4, -4],
    [-5, -2],
    [-3, -2],
  ];
  homes.forEach(([dx, dz], i) => world.buildings.add('home', cx + dx, cz + dz, 1, i * 37));
  world.buildings.add('work', cx + 4, cz + 3, 1, 5);
  world.buildings.add('work', cx + 5, cz + 3, 1, 9);
  world.events.emit('buildingsChanged', undefined);
}

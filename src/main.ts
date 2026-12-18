import { createRenderer } from './render/renderer';
import { createCameraControls } from './render/camera';
import { GroundView } from './render/ground';
import { TilePicker } from './render/picker';
import { TileCursor } from './render/cursor';
import { Grid } from './sim/grid';

const container = document.getElementById('app');
if (!container) throw new Error('#app container missing');

const MAP_SIZE = 64;
const START_SIZE = 16;

const view = createRenderer(container);
const grid = new Grid(MAP_SIZE, MAP_SIZE);
grid.unlockCentered(START_SIZE);

const ground = new GroundView(grid);
view.scene.add(ground.group);

const controls = createCameraControls(view.camera, view.renderer.domElement);
view.camera.position.set(11, 14, 11);
view.onFrame((dt) => controls.tick(dt));

const picker = new TilePicker(grid, view.camera, view.renderer.domElement);
const cursor = new TileCursor(grid);
view.scene.add(cursor.mesh);

view.renderer.domElement.addEventListener('pointermove', (e) => {
  const t = picker.pick(e.clientX, e.clientY);
  if (t) cursor.show(t.x, t.z, grid.isUnlocked(t.x, t.z));
  else cursor.hide();
});
view.renderer.domElement.addEventListener('pointerleave', () => cursor.hide());
view.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

view.start();

import { createRenderer } from './render/renderer';
import { createCameraControls } from './render/camera';
import { GroundView } from './render/ground';
import { TilePicker } from './render/picker';
import { TileCursor } from './render/cursor';
import { RoadView } from './render/roads';
import { PreviewView } from './render/preview';
import { World } from './sim/world';
import { ToolController } from './game/tools';
import { Hud } from './ui/hud';
import { Inspector } from './ui/inspector';
import { GoalsPanel } from './ui/goals';
import { TileXZ } from './game/paths';
import { BuildingView } from './render/buildings';
import { Game } from './game/game';
import { VehicleView } from './render/vehicles';
import { SignalView } from './render/signals';
import { StopView } from './render/stops';
import { HeatmapView } from './render/heatmap';
import { RoundaboutView } from './render/roundabouts';
import { tileCenter } from './sim/grid';
import { Tutorial } from './game/tutorial';
import { TutorialPanel } from './ui/tutorialPanel';
import { HelpOverlay } from './ui/help';
import { DayNightLighting } from './render/daynight';
import { ReportPanel } from './ui/report';
import { seedVillage } from './sim/scenario';
import { restore, serialize, storage } from './game/save';
import { Sound } from './ui/sound';
import { HappeningView } from './render/happening';
import { SceneryView } from './render/scenery';
import { UnlockCard } from './ui/unlockCard';
import { RainView } from './render/rain';
import { GameMode, NewGameDialog } from './ui/newGame';
import { UndoStack } from './game/undo';
import { LosBadgeView } from './render/losBadges';
import { Cloud } from './online/cloud';
import { decideSync, markerOf, syncMarker } from './online/sync';
import { LeaderboardDialog } from './ui/leaderboard';
import { CloudChoiceDialog } from './ui/cloudChoice';
import { isRankable } from './game/run';
import { Soundscape } from './ui/soundscape';

const container = document.getElementById('app');
if (!container) throw new Error('#app container missing');

const MAP_SIZE = 64;
const START_SIZE = 16;

const view = createRenderer(container);
const world = new World(MAP_SIZE, START_SIZE);
const grid = world.grid;

const ground = new GroundView(grid);
view.scene.add(ground.group);
const roads = new RoadView(grid, world.avenues);
view.scene.add(roads.group);
world.events.on('roadsChanged', () => roads.rebuild());
const buildingView = new BuildingView(world);
view.scene.add(buildingView.group);
world.events.on('buildingsChanged', () => buildingView.rebuild());

const signalView = new SignalView(world);
view.scene.add(signalView.group);
world.events.on('signalsChanged', () => signalView.rebuild());
world.events.on('roadsChanged', () => signalView.rebuild());
world.events.on('areaChanged', () => ground.refresh());
const game = new Game(world);
const stopView = new StopView(world, (t) => game.transit.waitingAt(t));
view.scene.add(stopView.group);
world.events.on('stopsChanged', () => stopView.rebuild());
world.events.on('roadsChanged', () => stopView.rebuild());
const saved = storage.load();
const NEW_MODE_KEY = 'traffic-lights:new-mode';
let startMode: GameMode = 'campaign';
try {
  if (localStorage.getItem(NEW_MODE_KEY) === 'sandbox') startMode = 'sandbox';
  localStorage.removeItem(NEW_MODE_KEY);
} catch {
  /* storage unavailable: campaign */
}
const loaded = !!saved && restore(game, saved);
if (!loaded) {
  seedVillage(world);
  if (startMode === 'sandbox') game.progression.startSandbox();
}
const scenery = new SceneryView(world);
view.scene.add(scenery.group);
world.events.on('roadsChanged', () => scenery.rebuild());
world.events.on('buildingsChanged', () => scenery.rebuild());
world.events.on('areaChanged', () => scenery.rebuild());
const roundaboutView = new RoundaboutView(world);
view.scene.add(roundaboutView.group);
world.events.on('roundaboutsChanged', () => roundaboutView.rebuild());
const lighting = new DayNightLighting(view.scene, view.sun, view.hemi);
const heatmap = new HeatmapView(grid);
view.scene.add(heatmap.group);
const tools = new ToolController(world);
const hud = new Hud(game, tools);
const inspector = new Inspector(game);
const goals = new GoalsPanel(game);
const tutorial = new Tutorial(game);
const tutorialPanel = new TutorialPanel(tutorial, (title) => hud.toast(`✅ ${title}`, 'good'));
const help = new HelpOverlay();
hud.root.append(tutorialPanel.root);
document.body.append(help.root);
hud.onHelp = () => help.toggle();
const sound = new Sound();
hud.setMuted(sound.muted);
hud.onToggleMute = () => {
  sound.setMuted(!sound.muted);
  hud.setMuted(sound.muted);
};
world.events.on('message', (m) => {
  if (m.kind === 'warn') sound.play('warn');
  else if (m.kind === 'good') sound.play('good');
});
game.progression.events.on('stageChanged', () => sound.play('stage'));
const rainView = new RainView();
view.scene.add(rainView.group);
const happeningView = new HappeningView(world);
view.scene.add(happeningView.group);
game.happenings.events.on('started', (h) => {
  happeningView.show(h);
  sound.cheer();
});
game.happenings.events.on('ended', () => happeningView.show(null));
const report = new ReportPanel(game.history, game.achievements);
game.achievements.events.on('earned', (a) => {
  hud.toast(`🏆 ${a.icon} ${a.name}: ${a.hint}`, 'good');
  sound.play('stage');
});
hud.root.append(report.root);
hud.onReport = () => report.toggle();
const losBadges = new LosBadgeView(world);
view.scene.add(losBadges.group);
report.junctions = () => [...game.traffic.junctionDelay].filter(([t]) => world.isJunction(grid.xOf(t), grid.zOf(t)));
report.describe = (t) => {
  const kind = world.signals.has(t) ? 'Lights' : world.roundabouts.has(t) ? 'Roundabout' : 'Junction';
  return `${kind} at ${grid.xOf(t)},${grid.zOf(t)}`;
};
report.onJump = (t) => hud.onJamClick(t);
hud.onToggleHeatmap = () => {
  heatmap.setVisible(!heatmap.visible);
  losBadges.setVisible(heatmap.visible);
  losBadges.update(game.traffic.junctionDelay);
  hud.setHeatmap(heatmap.visible);
  heatmap.updateDensity(game.traffic.density);
};
hud.onJamClick = (tile) => {
  const c = tileCenter(grid, grid.xOf(tile), grid.zOf(tile));
  const dx = c.x - controls.target.x;
  const dz = c.z - controls.target.z;
  controls.target.set(c.x, 0, c.z);
  view.camera.position.x += dx;
  view.camera.position.z += dz;
};
/** Set once the page is about to reload into another city; stops saves from overwriting it. */
let leaving = false;
const autosave = () => !leaving && storage.save(serialize(game));
setInterval(autosave, 20000);
window.addEventListener('beforeunload', autosave);
const undo = new UndoStack(world);
const doUndo = () => {
  if (undo.undo()) {
    hud.toast('↶ Undone', 'info');
    sound.play('demolish');
  } else hud.toast('Nothing to undo', 'warn');
};
hud.onUndo = doUndo;
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    doUndo();
  }
});
const newGame = new NewGameDialog();
document.body.append(newGame.root);
hud.onNewGame = () => newGame.show();
newGame.onPick = (mode) => {
  leaving = true;
  window.removeEventListener('beforeunload', autosave);
  storage.clear();
  tutorial.reset();
  try {
    localStorage.setItem(NEW_MODE_KEY, mode);
  } catch {
    /* falls back to the campaign */
  }
  location.reload();
};
if (!loaded && startMode === 'sandbox') tutorial.dismiss();
hud.onSave = () => {
  if (autosave()) hud.toast('Game saved', 'good');
  else hud.toast('Could not save (storage unavailable)', 'warn');
};
if (saved) hud.toast(`Welcome back! Loaded your ${game.progression.stage.name.toLowerCase()}.`, 'good');
hud.root.append(inspector.root, goals.root);
const unlockCard = new UnlockCard();
hud.root.append(unlockCard.root);
game.progression.events.on('stageAdvanced', (s) => {
  unlockCard.show(s);
  hud.markNew(s.unlocks);
});
document.body.append(hud.root);

// Online: leaderboard, sign-in and cloud saves. Hidden when Supabase isn't configured.
const cloud = new Cloud();
const currentRun = () =>
  game.progression.sandbox ? null : game.run.summary(world.buildings.totals().residents, game.trips.stats.flow);
/** True once this device's city is the one the cloud should hold. */
let cloudReady = false;
const submitRun = () => {
  const r = currentRun();
  if (cloud.player && r && isRankable(r)) void cloud.submitRun(r);
};
const pushCloud = async () => {
  if (!cloud.player || !cloudReady || leaving) return;
  const d = serialize(game);
  if (await cloud.pushSave(d)) syncMarker.save(markerOf(d));
};
if (cloud.enabled) {
  const board = new LeaderboardDialog(cloud);
  board.currentRun = currentRun;
  document.body.append(board.root);
  hud.addMenuButton('🏆', 'Leaderboard and account (L)', () => board.toggle());
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'l' || e.key === 'L') board.toggle();
  });
  const choice = new CloudChoiceDialog();
  document.body.append(choice.root);
  const loadCloud = (d: typeof saved) => {
    if (!d) return;
    leaving = true;
    window.removeEventListener('beforeunload', autosave);
    storage.save(d);
    syncMarker.save(markerOf(d));
    location.reload();
  };
  let syncedFor: string | null = null;
  cloud.events.on('player', async (p) => {
    if (!p) {
      cloudReady = false;
      syncedFor = null;
      return;
    }
    if (syncedFor === p.id) return;
    syncedFor = p.id;
    const remote = await cloud.pullSave();
    const local = serialize(game);
    const decision = decideSync(local, remote, syncMarker.load());
    if (decision !== 'push' && remote) {
      const pick = await choice.ask(local, remote, decision === 'offer-cloud');
      if (pick === 'cloud') return loadCloud(remote);
    }
    cloudReady = true;
    hud.toast(`☁️ Signed in as ${p.name}. Your city syncs to the cloud.`, 'good');
    await pushCloud();
    submitRun();
  });
  game.progression.events.on('stageAdvanced', () => {
    submitRun();
    void pushCloud();
  });
  setInterval(() => {
    submitRun();
    void pushCloud();
  }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void pushCloud();
  });
}

let uiTimer = 0;
const vehicleView = new VehicleView();
view.scene.add(vehicleView.group);
view.onFrame((dt) => {
  game.update(dt);
  vehicleView.update(game.traffic.vehicles);
  signalView.update();
  heatmap.update(dt);
  happeningView.update(dt);
  lighting.update(game.clock.hour, game.weather.intensity);
  buildingView.setNight(Math.max(lighting.night, game.weather.intensity * 0.35));
  rainView.update(dt, game.weather.intensity, controls.target);
  uiTimer += dt;
  if (uiTimer > 0.25) {
    uiTimer = 0;
    hud.update();
    heatmap.setJams(game.jams);
    heatmap.updateDensity(game.traffic.density);
    losBadges.update(game.traffic.junctionDelay);
    hud.reportJams(game.jams.map((j) => j.tile), game.traffic.time);
    stopView.update();
    inspector.refresh();
    goals.update();
    tutorialPanel.update();
    report.update();
    sound.setTraffic(game.speed === 0 ? 0 : game.traffic.vehicles.length);
    sound.setRain(game.weather.intensity);
    soundscape.update(0.25, lighting.night);
  }
  buildingView.updateWarnings(dt);
});

const controls = createCameraControls(view.camera, view.renderer.domElement);
const soundscape = new Soundscape(sound, game, view.camera, () => controls.target);
view.camera.position.set(11, 14, 11);
view.onFrame((dt) => {
  controls.setOneFingerPan(tools.tool === 'select');
  controls.tick(dt);
});


const picker = new TilePicker(grid, view.camera, view.renderer.domElement);
const cursor = new TileCursor(grid);
const preview = new PreviewView(grid);
view.scene.add(cursor.mesh, preview.mesh);

let hover: TileXZ | null = null;
let pointer = { x: 0, y: 0 };
/** Fingers currently on the canvas. */
const touches = new Set<number>();
/** Where an inspect tap started; it only counts if the finger barely moved. */
let tapStart: { id: number; x: number; y: number } | null = null;

function refreshPreview(): void {
  const p = tools.preview(hover);
  if (p && (tools.dragging || tools.tool !== 'select')) {
    preview.show(p.tiles, p.valid);
    hud.setTip(p.label, pointer.x, pointer.y);
  } else {
    preview.clear();
    hud.setTip('', 0, 0);
  }
  if (hover && tools.tool === 'select') cursor.show(hover.x, hover.z, true);
  else cursor.hide();
}

const canvas = view.renderer.domElement;
canvas.addEventListener('pointermove', (e) => {
  pointer = { x: e.clientX, y: e.clientY };
  hover = picker.pick(e.clientX, e.clientY);
  if (hover) tools.move(hover);
  refreshPreview();
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (e.pointerType === 'touch') {
    touches.add(e.pointerId);
    if (touches.size > 1) {
      // A second finger means a camera gesture: drop any build drag or tap.
      tools.cancel();
      tapStart = null;
      refreshPreview();
      return;
    }
    if (tools.tool === 'select') {
      tapStart = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
  }
  const t = picker.pick(e.clientX, e.clientY);
  if (!t) return;
  if (tools.tool === 'select') {
    sound.play('click');
    inspector.select(t);
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  tools.begin(t);
  refreshPreview();
});
const endTouch = (e: PointerEvent) => {
  touches.delete(e.pointerId);
  if (e.type === 'pointercancel') {
    tapStart = null;
    tools.cancel();
    refreshPreview();
  }
};
canvas.addEventListener('pointercancel', endTouch);
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') {
    endTouch(e);
    if (tapStart && tapStart.id === e.pointerId) {
      const moved = Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y);
      tapStart = null;
      const t = moved < 10 ? picker.pick(e.clientX, e.clientY) : null;
      if (t) {
        sound.play('click');
        inspector.select(t);
      }
      return;
    }
  }
  if (e.button === 0 && tools.dragging) {
    const before = world.money;
    undo.begin();
    tools.commit();
    undo.commit();
    if (world.money < before) sound.play('build');
    else if (world.money > before) sound.play('demolish');
    refreshPreview();
  }
});
canvas.addEventListener('pointerleave', () => {
  hover = null;
  refreshPreview();
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  tools.cancel();
  refreshPreview();
});

view.start();

if (import.meta.env.DEV) {
  (window as unknown as { __game: unknown }).__game = { world, view, tools, game, controls, sound };
}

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
import { describeDelta, isRankable, splitDelta } from './game/run';
import { lastRank, rankLabel, Standing } from './online/standing';
import { PlayerChip } from './ui/playerChip';
import { TitleScreen } from './ui/titleScreen';
import { DAY_LENGTH } from './sim/clock';
import { el } from './ui/dom';
import { SkyView } from './render/sky';
import { StreetlightView } from './render/streetlights';
import { CloudShadows } from './render/clouds';
import { Birds } from './render/birds';
import { moodFor, Music } from './ui/music';
import { EmergencyView } from './render/emergency';
import { FireworksView } from './render/fireworks';
import { PedestrianView } from './render/pedestrians';
import { SnowView } from './render/snow';
import { isWinter, nextSnowCover } from './game/season';
import { DailyMissions } from './game/missions';
import { MissionsPanel } from './ui/missionsPanel';
import * as THREE from 'three';
import { PhotoMode, photoName } from './ui/photoMode';
import type { Sfx } from './ui/sound';
import type { ToolId } from './game/tools';

/** Placing different things sounds different. */
const BUILD_SOUND: Partial<Record<ToolId, Sfx>> = { signal: 'signal', roundabout: 'roundabout', bus: 'stop', taxi: 'stop', rideshare: 'stop', avenue: 'avenue' };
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
const SKIP_TITLE_KEY = 'traffic-lights:skip-title';
/** Things to show once the title screen closes (the HUD is hidden behind it). */
const afterTitle: (() => void)[] = [];
let startMode: GameMode = 'campaign';
/** Skip the title screen when the page reloaded on the player's own request (new game, cloud city). */
let skipTitle = false;
try {
  const picked = localStorage.getItem(NEW_MODE_KEY);
  if (picked === 'sandbox') startMode = 'sandbox';
  skipTitle = !!picked || sessionStorage.getItem(SKIP_TITLE_KEY) === '1';
  localStorage.removeItem(NEW_MODE_KEY);
  sessionStorage.removeItem(SKIP_TITLE_KEY);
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
const sky = new SkyView();
view.scene.add(sky.group);
const streetlights = new StreetlightView(grid);
view.scene.add(streetlights.group);
streetlights.rebuild();
world.events.on('roadsChanged', () => streetlights.rebuild());
const pedestrians = new PedestrianView(grid);
view.scene.add(pedestrians.group);
pedestrians.rebuild();
world.events.on('roadsChanged', () => pedestrians.rebuild());
const clouds = new CloudShadows();
view.scene.add(clouds.group);
const birds = new Birds(Math.max(grid.width, grid.height) * 0.6);
view.scene.add(birds.group);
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
const music = new Music(sound);
const musicBtn = hud.addMenuButton('🎵', '', () => {
  music.setEnabled(!music.enabled);
  showMusic();
});
const showMusic = () => {
  musicBtn.classList.toggle('active', music.enabled);
  musicBtn.title = music.enabled ? 'Music on (click to turn off)' : 'Music off (click to turn on)';
};
showMusic();
const photo = new PhotoMode();
document.body.append(photo.root);
hud.addMenuButton('📷', 'Photo mode: hide the interface and save a picture (P)', () => photo.toggle());
photo.onChange = (on) => {
  hud.root.classList.toggle('photo', on);
  if (on) hud.toast('📷 Photo mode', 'info');
};
photo.onShoot = async () => {
  photo.root.style.visibility = 'hidden';
  const blob = await view.capture();
  photo.root.style.visibility = '';
  const flash = el('div', 'photo-flash');
  document.body.append(flash);
  setTimeout(() => flash.remove(), 500);
  sound.play('click');
  if (!blob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = photoName(game.clock.day, game.clock.label());
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
const qualityBtn = hud.addMenuButton('✨', '', () => {
  view.setQuality(view.quality === 'high' ? 'low' : 'high');
  showQuality();
  hud.toast(view.quality === 'high' ? '✨ High graphics: glow, sharp shadows, full resolution' : '🔋 Low graphics: faster on older devices', 'info');
});
const showQuality = () => {
  qualityBtn.classList.toggle('active', view.quality === 'high');
  qualityBtn.title = `Graphics: ${view.quality} (click to switch)`;
};
showQuality();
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
const snowView = new SnowView();
view.scene.add(snowView.group);
game.weather.snow = isWinter();
/** Settled snow on the ground, 0..1. */
let snowCover = 0;
let shownCover = 0;
const happeningView = new HappeningView(world);
view.scene.add(happeningView.group);
game.happenings.events.on('started', (h) => {
  happeningView.show(h);
  sound.cheer();
});
game.happenings.events.on('ended', () => happeningView.show(null));
const fireworks = new FireworksView();
view.scene.add(fireworks.group);
const screenX = new THREE.Vector3();
const panOf = (x: number, y: number, z: number) => screenX.set(x, y, z).project(view.camera).x;
fireworks.onLaunch = (x, z) => sound.firework('launch', panOf(x, 0, z));
fireworks.onBurst = (x, y, z) => sound.firework('burst', panOf(x, y, z));
const emergencyView = new EmergencyView(world);
view.scene.add(emergencyView.group);
game.emergencies.events.on('dispatched', (e) => {
  emergencyView.show(e);
  sound.play('warn');
  const t = hud.toast(`🚑 Emergency! An ambulance is on its way (target ${e.target}s). Keep its route clear. Click to look`, 'warn', 6000);
  t.classList.add('clickable');
  t.addEventListener('click', () => hud.onJamClick(grid.idx(e.x, e.z)));
});
game.emergencies.events.on('resolved', (e) => {
  emergencyView.show(null);
  if (e.onTime) sound.play('good');
});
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
report.emergencies = () => {
  const st = game.emergencies.stats;
  const done = st.onTime + st.late;
  if (done === 0) return game.progression.stageIndex >= 1 ? 'No calls answered yet.' : 'Emergency calls start once you reach Town.';
  return `${st.onTime} of ${done} ambulances on time · average ${Math.round(game.emergencies.averageResponse)}s`;
};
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
const welcome = () => {
  if (saved && loaded) hud.toast(`Welcome back! Loaded your ${game.progression.stage.name.toLowerCase()}.`, 'good');
};
hud.root.append(inspector.root, goals.root);
// Daily missions: the same three goals for every player each day, campaign only.
const missions = new DailyMissions(
  () => game.progression.stageIndex,
  (f) => game.progression.unlocked.has(f),
);
const missionsPanel = new MissionsPanel(missions);
if (!game.progression.sandbox) goals.root.append(missionsPanel.root);
missions.onComplete = (m) => {
  world.earn(m.reward);
  hud.toast(`📅 Mission complete! +$${m.reward.toLocaleString()}`, 'good', 4000);
  sound.play('rank');
};
const unlockCard = new UnlockCard();
hud.root.append(unlockCard.root);
/** Extra line for the stage card about the ranking; set once online features load. */
let stageCardExtra: () => HTMLElement | null = () => null;
game.progression.events.on('stageAdvanced', (s) => {
  // A bigger show for the final stage.
  fireworks.celebrate(controls.target, game.progression.isFinal ? 24 : 10);
  unlockCard.show(s, stageCardExtra());
  hud.markNew(s.unlocks);
});
document.body.append(hud.root);

// Online: global ranking, sign-in and cloud saves. Hidden when Supabase isn't configured.
const cloud = new Cloud();
const standing = new Standing(cloud);
const currentRun = () =>
  game.progression.sandbox ? null : game.run.summary(world.buildings.totals().residents, game.trips.stats.flow);
/** True once this device's city is the one the cloud should hold. */
let cloudReady = false;
const board = new LeaderboardDialog(cloud, standing);
board.currentRun = currentRun;
const chip = new PlayerChip();
/** Refresh the ranking after a submit; celebrate when the player climbs. */
const refreshStanding = async () => {
  const before = standing.state.rank;
  const s = await standing.refresh();
  if (s.rank && (before === null || s.rank < before) && cloudReady) {
    chip.celebrate();
    fireworks.celebrate(controls.target, 6);
    hud.toast(before === null ? `🏆 You're on the global ranking at ${rankLabel(s.rank, s.players)}!` : `🏆 You climbed to ${rankLabel(s.rank, s.players)} on the global ranking!`, 'good', 4500);
    sound.play('rank');
  }
};
const submitRun = async () => {
  const r = currentRun();
  if (!cloud.player || !r || !isRankable(r)) return;
  if (!(await cloud.submitRun(r))) await refreshStanding();
};
const pushCloud = async () => {
  if (!cloud.player || !cloudReady || leaving) return;
  const d = serialize(game);
  if (await cloud.pushSave(d)) syncMarker.save(markerOf(d));
};
/** The #1 run, for pace comparisons; refreshed with the standing. */
let leader: { name: string; userId: string; stageTimes: number[] } | null = null;
const loadLeader = async () => {
  leader = await cloud.leader().catch(() => null);
  renderRankLine();
};
/** "⏱ 0.3 days ahead of Ada at Town", or '' when there is nothing to compare. */
const paceLine = (): string => {
  if (!leader || game.progression.sandbox || leader.userId === cloud.player?.id) return '';
  const stage = game.run.stage;
  const d = splitDelta(game.run.stageTimes, leader.stageTimes, stage);
  if (d === null) return '';
  return `⏱ ${describeDelta(d)} #1 (${leader.name}) at ${game.progression.stage.name}`;
};
/** Goals-panel line saying whether this run counts and where the player stands. */
const renderRankLine = () => {
  if (!cloud.enabled) return;
  const s = standing.state;
  const pace = paceLine();
  if (game.progression.sandbox) goals.setRanking('🧪 Sandbox: not ranked', 'muted');
  else if (!s.player) goals.setRanking(`🔒 Not ranked. Sign in to join the global ranking →${pace ? `\n${pace}` : ''}`, 'locked');
  else if (game.run.stage === 0) goals.setRanking(s.rank ? `🏆 Best ${rankLabel(s.rank, s.players)} · reach Town to rank this run` : '🏆 Ranked run: reach Town to get on the board', 'ranked');
  else goals.setRanking(`${s.rank ? `🏆 Ranked run · best ${rankLabel(s.rank, s.players)}` : '🏆 Ranked run · submitting…'}${pace ? `\n${pace}` : ''}`, 'ranked');
};
goals.onRankClick = () => board.show(cloud.player ? 'ranking' : 'account');
/** Ranks already compared this session, so the overtaken notice shows once. */
let rankChecked = false;
standing.events.on('changed', (s) => {
  chip.render(s);
  renderRankLine();
  if (!s.player || !s.rank) return;
  const before = lastRank.load(s.player.id);
  if (!rankChecked && before !== null && s.rank > before) {
    const n = s.rank - before;
    const text = `📉 ${n === 1 ? 'Someone has' : `${n} players have`} overtaken you since your last visit: you're now ${rankLabel(s.rank, s.players)}. Win it back!`;
    // Behind the title screen the HUD is hidden: show it once play starts.
    if (title) afterTitle.push(() => hud.toast(text, 'warn', 6000));
    else hud.toast(text, 'warn', 6000);
  }
  rankChecked = true;
  lastRank.save(s.player.id, s.rank);
});
game.progression.events.on('stageChanged', renderRankLine);
if (cloud.enabled) {
  document.body.append(board.root);
  chip.onClick = (tab) => board.show(tab);
  hud.topbar.append(chip.root);
  renderRankLine();
  void loadLeader();
  // Signed-out players get no sign-in event, so ask once for the field size.
  void standing.refresh();
  game.progression.events.on('stageAdvanced', () => void loadLeader());
  hud.addMenuButton('🏆', 'Global ranking and account (L)', () => board.toggle());
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'l' || e.key === 'L') board.toggle();
    else if (e.key === 'Escape') board.hide();
  });
  stageCardExtra = () => {
    if (game.progression.sandbox) return null;
    const box = el('div', 'unlock-rank');
    if (!cloud.player) {
      box.append(el('div', '', '🔒 This run is not on the global ranking yet.'));
      const b = el('button', 'lb-cta', '🔑 Sign in to claim your spot');
      b.addEventListener('click', () => {
        unlockCard.root.style.display = 'none';
        board.show('account');
      });
      box.append(b);
    } else {
      const days = (game.run.stageTimes[game.run.stage] ?? 0) / DAY_LENGTH;
      box.append(el('div', '', `🏆 Submitted to the global ranking: ${game.progression.stage.name} in ${days.toFixed(1)} days.`));
    }
    const pace = paceLine();
    if (pace) box.append(el('div', 'unlock-pace', pace));
    return box;
  };
  const choice = new CloudChoiceDialog();
  document.body.append(choice.root);
  const loadCloud = (d: typeof saved) => {
    if (!d) return;
    leaving = true;
    window.removeEventListener('beforeunload', autosave);
    storage.save(d);
    syncMarker.save(markerOf(d));
    try {
      sessionStorage.setItem(SKIP_TITLE_KEY, '1');
    } catch {
      /* the title shows again: harmless */
    }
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
    await submitRun();
  });
  game.progression.events.on('stageAdvanced', () => {
    void submitRun();
    void pushCloud();
  });
  setInterval(() => {
    void submitRun();
    void pushCloud();
  }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void pushCloud();
  });
}

// Title screen: the first thing a player sees, with the ranking and sign-in up front.
const describeSave = (): string | null => {
  if (!saved || !loaded) return null;
  const p = game.progression;
  const mode = p.sandbox ? '🧪 Sandbox' : `${p.stage.icon} ${p.stage.name}`;
  return `${mode} · day ${game.clock.day} · 👥 ${world.buildings.totals().residents.toLocaleString()}`;
};
let title: TitleScreen | null = null;
if (!skipTitle) {
  title = new TitleScreen(cloud, standing, { saved: describeSave() });
  document.body.append(title.root);
  hud.root.classList.add('behind-title');
  hud.setSpeed(0);
  const resume = () => {
    hud.root.classList.remove('behind-title');
    hud.setSpeed(1);
    title = null;
    for (const fn of afterTitle.splice(0)) fn();
  };
  title.onContinue = () => {
    resume();
    welcome();
  };
  title.onNew = (mode) => {
    // A fresh village is already a new campaign: just start playing.
    if (mode === 'campaign' && !loaded) return resume();
    newGame.onPick(mode);
  };
  title.onHelp = () => help.toggle();
  title.onRanking = (tab) => board.show(tab);
  // Keep the game's shortcuts quiet behind the title; Enter continues.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!title || e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape') {
        board.hide();
        help.hide();
      } else if (e.key === 'Enter' && !board.visible && !help.visible) {
        (title.root.querySelector('.title-item.primary') as HTMLButtonElement | null)?.click();
      } else if (e.key === '?') help.toggle();
      else if ((e.key === 'l' || e.key === 'L') && cloud.enabled) board.toggle();
      e.stopImmediatePropagation();
    },
    true,
  );
} else welcome();

let uiTimer = 0;
/** Roads dry out slowly after rain. */
let wetness = 0;
/** How many pedestrians to show; refreshed with the HUD. */
let crowdTarget = 0;
const vehicleView = new VehicleView();
view.scene.add(vehicleView.group);
view.onFrame((dt) => {
  game.update(dt);
  vehicleView.update(game.traffic.vehicles);
  signalView.update();
  heatmap.update(dt);
  happeningView.update(dt);
  fireworks.update(dt);
  pedestrians.update(dt * game.speed, crowdTarget);
  emergencyView.update(dt, view.camera);
  lighting.update(game.clock.hour, game.weather.intensity);
  const gloom = Math.max(lighting.night, game.weather.intensity * 0.35);
  buildingView.setNight(gloom);
  streetlights.setNight(gloom);
  signalView.setNight(gloom);
  wetness += (game.weather.intensity - wetness) * Math.min(1, dt * 0.25);
  roads.setWet(wetness);
  vehicleView.setNight(gloom);
  sky.update(view.camera, lighting.sky, lighting.top, lighting.sunDir, lighting.glow, lighting.night, game.weather.intensity);
  clouds.update(dt * Math.max(game.speed, 0.3), game.weather.intensity);
  birds.update(dt, lighting.night < 0.2 && game.weather.intensity < 0.1);
  view.setBloom(gloom);
  if (game.weather.snow) {
    snowView.update(dt, game.weather.intensity, controls.target);
    snowCover = nextSnowCover(snowCover, game.weather.intensity, dt * game.speed);
    // Recolour only when the cover has visibly changed.
    if (Math.abs(snowCover - shownCover) > 0.01 || (snowCover === 0 && shownCover !== 0)) {
      shownCover = snowCover;
      ground.setSnow(snowCover);
      scenery.setSnow(snowCover);
    }
  } else rainView.update(dt, game.weather.intensity, controls.target);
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
    if (!game.progression.sandbox && game.speed > 0) {
      missions.update(
        {
          trips: game.trips.stats.completed,
          ambulance: game.emergencies.stats.onTime,
          signals: world.signals.size,
          riders: game.transit.stats.riders,
          taxi: game.hail.stats.taxiRides,
          income: game.trips.stats.income,
          walk: game.trips.stats.walked,
          flowOk: game.trips.stats.flow > 0.75 && game.traffic.vehicles.length > 0,
        },
        0.25 * game.speed,
      );
      missionsPanel.update();
    }
    tutorialPanel.update();
    report.update();
    // Traffic sounds louder close up, fading as the camera pulls back.
    const zoom = Math.max(0.25, Math.min(1.6, 22 / view.camera.position.distanceTo(controls.target)));
    sound.setTraffic(game.speed === 0 ? 0 : game.traffic.vehicles.length * zoom * zoom);
    // Snow falls almost silently: just a soft hush instead of the rain's hiss.
    sound.setRain(game.weather.intensity * (game.weather.snow ? 0.2 : 1));
    soundscape.update(0.25, lighting.night);
    // Fewer people out at night or in the rain.
    crowdTarget = world.buildings.totals().residents * 0.22 * (1 - 0.75 * lighting.night) * (1 - 0.6 * game.weather.intensity);
    music.start();
    music.paused = game.speed === 0;
    music.setMood(moodFor(lighting.night, game.weather.intensity, !!game.happenings.current));
  }
  buildingView.updateWarnings(dt);
});

const controls = createCameraControls(view.camera, view.renderer.domElement);
const soundscape = new Soundscape(sound, game, view.camera, () => controls.target);
view.camera.position.set(11, 14, 11);
view.onFrame((dt) => {
  if (title || (photo.active && photo.orbit)) {
    // Slow orbit around the city behind the title screen or in photo mode.
    const a = dt * 0.06;
    const ox = view.camera.position.x - controls.target.x;
    const oz = view.camera.position.z - controls.target.z;
    view.camera.position.x = controls.target.x + ox * Math.cos(a) - oz * Math.sin(a);
    view.camera.position.z = controls.target.z + ox * Math.sin(a) + oz * Math.cos(a);
  }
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
    if (world.money < before) sound.play(BUILD_SOUND[tools.tool] ?? 'build');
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
  (window as unknown as { __game: unknown }).__game = { world, view, tools, game, controls, sound, standing, photo, cloud, fireworks, pedestrians, birds };
}

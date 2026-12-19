<div align="center">

# 🚦 Traffic Lights

**A low-poly 3D traffic engineering game, built with Three.js.**

You are the city's traffic engineer. Lay out the streets, tame junctions with
lights and roundabouts, and give people other ways to travel. If the city keeps
moving, it grows from a village into a megacity.

### [▶ Play it in your browser](https://raphael-ms.github.io/traffic-lights/)

![A growing city with avenues, roundabouts, signals and bus stops](docs/screens/hero.jpg)

</div>

## How it plays

- **Daily missions.** Every day brings three new missions, the same for every
  player: complete trips, keep traffic flowing, get ambulances there on time.
  Each pays a cash reward that grows with your city.

- **Every car is simulated.** Residents travel between homes, jobs and shops,
  and each one picks a route with A* that takes congestion into account.
  Junctions use reservations, so a bad layout will gridlock.
- **Traffic flow drives growth.** Taxes pay for construction. The city only
  grows while trips get where they're going, and failed or slow trips lower
  your flow score.
- **Five stages:** Village → Town → City → Metropolis → Megacity. Each stage
  unlocks more land and new tools.
- **Sandbox:** pick it from ↺ New for the whole map, every tool and $1,000,000,
  with no goals.
- **Day and night:** rush hours bring demand peaks in the morning and evening.
- **Weather:** from Town on, passing showers slow every driver by up to 25%,
  so a network running near capacity feels it first.
- **Crowd events:** from Town on, concerts, games and sales send a surge of
  visitors to one venue. Big games are played at stadiums, which host most
  events once your city has one.
- **Winter:** from December to February, showers fall as snow that slowly
  blankets the ground and frosts the trees.
- **Emergencies:** from Town on, someone sometimes needs help and an
  ambulance races across town with its siren on. It can run red lights but
  still gets stuck in jams. Arrive within the target time for a bonus.
- **Street life:** people walk the sidewalks, more of them in bigger cities
  and fewer at night or in the rain.
- **Day and night lighting:** at dusk the streetlights come on, cars switch
  on their headlights, windows light up and the stars come out. Press ✨ to
  switch between high and low graphics.
- **Celebrations:** reaching a new stage or climbing the ranking sets off
  fireworks over the city.
- **Music:** a generative soundtrack changes with the time of day, the
  weather and crowd events. Press 🎵 to turn it off.
- **Sound:** every effect is synthesized, so there are no audio files. Stuck
  drivers honk from where the jam is on screen, crowds roar when an event
  starts, thunder rolls in heavy rain, and birds by day give way to crickets
  at night.

## Screens

### Compete on the global ranking

The start screen is a game menu: **Continue**, **New game**, **Load game**
(this device or your cloud save), **Ranking** and **Create account**, with
the live top 3 underneath. Sign in with your email (no password) and your
campaign runs go on the board. Your place stays in the top bar while you
play, and the goals panel shows your pace against the #1 run.

<table>
  <tr>
    <td><img src="docs/screens/title.jpg" alt="Start screen menu with New game, Load game, Ranking and Create account" /></td>
    <td><img src="docs/screens/ranking.jpg" alt="Ranking dialog with podium and weekly board" /></td>
  </tr>
  <tr>
    <td align="center"><sub>The start screen menu</sub></td>
    <td align="center"><sub>All-time, weekly and biggest-city boards</sub></td>
  </tr>
</table>

### Start small

Every campaign starts with four houses, a farm and $2,000. A short tutorial
walks you through your first roads, lights and stage goals.

![The starting village with the tutorial panel and stage goals](docs/screens/start.jpg)

### A city that looks the part

Each building type changes as it grows denser. Houses become apartment
blocks with balconies, corner stores become supermarkets and malls, and
workshops become towers. Some larger workplaces become stadiums with
floodlights. At night the windows light up.

![Close-up of towers, shops and a stadium](docs/screens/buildings.jpg)

### Find the bottlenecks

Press **T** for the traffic heatmap. Roads go from green to red as they fill
up, and every junction gets a Level of Service grade (A–F) based on its
measured delay.

![Traffic heatmap during the morning rush with junction grades](docs/screens/heatmap.jpg)

### Tune every junction

Click a signal to see what it's doing right now. You can change its green times,
switch it between fixed and adaptive timing, or set up a 🌊 green wave along
the road.

![Inspector panel for an adaptive signalized junction](docs/screens/inspector.jpg)

### Read the city report

Press **R** for charts of flow, population, vehicles and budget. The report also
shows how people get around (car, bus, taxi, ride-hail, walk), lists the
slowest junctions and tracks your achievements.

![City report with charts, trip mode split and slowest junctions](docs/screens/report.jpg)

### Day, night, rain and snow

<table>
  <tr>
    <td><img src="docs/screens/night.jpg" alt="The city at night with streetlights and headlights" /></td>
    <td><img src="docs/screens/rain.jpg" alt="A rain shower over the city" /></td>
  </tr>
  <tr>
    <td align="center"><sub>At night streetlights, headlights and windows light up</sub></td>
    <td align="center"><sub>Showers slow every driver on wet roads</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screens/snow.jpg" alt="Snow settling over the city in winter" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>In winter the showers fall as snow</sub></td>
  </tr>
</table>

### Campaign or sandbox, on any screen

<table>
  <tr>
    <td width="38%"><img src="docs/screens/newgame.jpg" alt="New game dialog" /><br /><br /><img src="docs/screens/help.jpg" alt="How to play overlay" /></td>
    <td width="24%" align="center"><img src="docs/screens/mobile.jpg" alt="The game on a phone" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Pick a mode, and press <b>?</b> any time for the controls</sub></td>
    <td align="center"><sub>Touch controls and a phone layout</sub></td>
  </tr>
</table>

## Tools

| Key | Tool | Notes |
| --- | --- | --- |
| 1 | 🔍 Inspect | Click a tile, signal or stop to see details |
| 2 | 🛣️ Road | Drag to build a two-way street |
| 8 | 🛤️ Avenue | Two lanes each way; cars choose lanes ahead of turns (City) |
| 9 | ⬆️ One-way | Drag along a straight road to set its direction; click to cycle (Town) |
| 3 | 🚦 Lights | Fixed or adaptive (City) timing |
| 7 | ⭕ Roundabout | Yield-on-entry ring (Town) |
| 4 | 🚏 Bus stop | Stops link up into bus lines, and riders can transfer between lines (Town) |
| 5 | 🚕 Taxi stand | Each stand runs its own fleet of cabs (City) |
| 6 | 📱 Ride-hail | A pickup zone for app-based rides (Metropolis) |
| 0 | 🚜 Bulldoze | Remove roads and fixtures for a partial refund |

## Controls

| Input | Action |
| --- | --- |
| Right-drag / WASD | Pan the camera |
| Scroll | Zoom |
| Middle-drag | Rotate |
| Right-click / Esc | Cancel a drag |
| Ctrl/⌘ + Z | Undo the last build or bulldoze |
| Space | Pause / resume |
| T | Traffic heatmap |
| R | City report |
| M | Mute / unmute |
| L | Global ranking and account |
| P | Photo mode: hide the interface and save a picture |
| ? | How to play |

Your game saves to the browser automatically.

## Global ranking and accounts

The game opens on a title screen that shows the top of the **global ranking**
next to a **Sign in / Create account** button. In game, the badge in the top
right corner shows who you are and your place (for example *🏆 #3 of 41*),
and the goals panel says whether the current run is ranked. Click either one,
or press **L**, to open the ranking.

- **All time:** campaign runs rank by the highest stage reached, then by the
  fewest in-game days it took to get there.
- **This week:** the same, counting only runs played since Monday (UTC).
- **Biggest cities:** every player's best run, by population.

Signing in needs no password: enter a display name and your email and open
the link it sends you. While you're signed in, your runs go on the ranking and
your city syncs to the cloud, so you can carry on from another device. Sandbox
games are not ranked.

These features use [Supabase](https://supabase.com) and only appear when it's
configured. To set it up:

1. Create a Supabase project and run
   `supabase/migrations/20261218000000_leaderboard_and_cloud_saves.sql` in its
   SQL editor (or `supabase db push`).
2. Under **Authentication → URL Configuration**, set the Site URL to where the
   game is served and add it, plus `http://localhost:5173/`, to the redirect URLs.
3. Copy `.env.example` to `.env.local` and fill in the project URL and
   publishable (anon) key. For GitHub Pages, set the `NEXT_PUBLIC_SUPABASE_URL`
   and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` repository variables.

Scores are reported by the browser, so a determined player could fake one.
The database only stops players from writing other players' runs or moving a
run backwards.

## Development

```bash
npm install
npm run dev      # start the dev server
npm test         # run simulation unit tests
npm run build    # type-check and build for production
```

The code lives in `src/`:

| Folder | What's in it |
| --- | --- |
| `sim/` | Headless simulation: grid, lanes, junctions, traffic, trips, transit, weather |
| `game/` | Game loop, tools, progression, achievements, tutorial, saves, undo |
| `render/` | The Three.js scene: roads, buildings, vehicles, signals, heatmap, day/night, rain |
| `ui/` | DOM overlays: HUD, inspector, goals, report, help, dialogs, sound, leaderboard |
| `online/` | Supabase client: sign-in, run submission, leaderboard, cloud-save sync |

Every merge to `main` deploys to GitHub Pages.

## License

MIT

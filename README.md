# traffic-lights

A low-poly 3D traffic engineering game built with Three.js. You are the city's
traffic engineer. Lay out the street network, tame junctions with lights and
roundabouts, and give people other ways to travel (buses, taxis, ride-hail).
If the city keeps moving, it grows from a village into a megacity.

**Play it:** https://raphael-ms.github.io/traffic-lights/

![A megacity with avenues, roundabouts, signals and bus stops](docs/screenshot.png)

## How it plays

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

### Tools

| Key | Tool | Notes |
| --- | --- | --- |
| 1 | Inspect | Click a tile, signal or stop to see details |
| 2 | Road | Drag to build a two-way street |
| 8 | Avenue | Two lanes each way; cars choose lanes ahead of turns (City) |
| 9 | One-way | Drag along a straight road to set its direction; click to cycle (Town) |
| 3 | Lights | Fixed or adaptive (City) timing |
| 7 | Roundabout | Yield-on-entry ring (Town) |
| 4 | Bus stop | Stops link up into bus lines, and riders can transfer between lines (Town) |
| 5 | Taxi stand | Each stand runs its own fleet of cabs (City) |
| 6 | Ride-hail | A pickup zone for app-based rides (Metropolis) |
| 0 | Bulldoze | Remove roads and fixtures for a partial refund |

Other keys: **Space** pauses, **T** toggles the traffic heatmap, **R** opens
the city report (charts and achievements), **M** mutes, **?** shows help.
In the signal inspector, the 🌊 buttons set up a green wave along the road.
From Town on, concerts, games and sales send crowds to one venue, so be ready. Your game saves to the browser
automatically.

## Development

```bash
npm install
npm run dev      # start the dev server
npm test         # run simulation unit tests
npm run build    # type-check and build for production
```

The code lives in `src/`: `sim/` holds the headless simulation (grid, traffic,
trips, transit), `game/` handles the loop, progression and saves, `render/`
draws the Three.js scene, and `ui/` contains the DOM overlays.

Every merge to `main` deploys to GitHub Pages.

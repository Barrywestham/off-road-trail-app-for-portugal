# Terra Batida

Off-road trail app for Portugal, for 4x4s and quads.

- A 10-day north to south trip from Rio Caldo to Lagos (898 km, about 76% dirt), with fuel stops and places to sleep
- 30 loops in 15 areas, from Rio Caldo to the Algarve
- Plan your own route by tapping the map; it follows real tracks
- Roadbook, height profile, driving time and fuel for each route
- Save routes, and export or open GPX files

## Run it

It is a plain web page with no build step, but it needs a web server:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

| Path | What it is |
|---|---|
| `index.html`, `app.css`, `app.js` | The app |
| `data/` | Tracks (JSON) and terrain heights (PNG) for each area and trip day |
| `scripts/` | Scripts that make `data/` from open map data |

To rebuild the data: `pip install -r scripts/requirements.txt`, then `scripts/rebuild.sh`. The areas and trip stops are listed at the top of `scripts/build_routes.py`. The map release is set in the `pull_*.py` files; old releases are taken down, so update it if a download fails.

To test: start the server on port 8123, then run `mkdir -p work && node smoke_test.js` in `scripts/` (needs Playwright).

## Before you drive

The routes were worked out from map data and nobody has driven them. Expect locked gates, private land and washed-out tracks. Check fire closures and local rules first. Signs on the ground always win.

## Known limits

- Saved routes stay in one browser.
- It does not work offline yet. Live position is written but not tested.

## Data credits

- Tracks and places: © OpenStreetMap contributors, under the [Open Database License](https://www.openstreetmap.org/copyright), through [Overture Maps](https://docs.overturemaps.org/attribution/)
- Fuel stops and lodging: Overture Maps places
- Terrain: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/)
- Country outline: Natural Earth, through world-atlas

<div align="center">

<img src="public/icon.svg" width="72" alt="">

# TinkerShape

**As easy as Tinkercad, as exact as Onshape, and all on your own computer.**

[![CI](https://github.com/thmsklg/tinker-shape/actions/workflows/ci.yml/badge.svg)](https://github.com/thmsklg/tinker-shape/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-6db25a)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/advanced-dark.png">
  <img src="docs/images/advanced-light.png" alt="A bearing bracket in Advanced mode, with its feature list, the settings of the open feature and the view cube">
</picture>

</div>

TinkerShape is an open-source CAD app that runs in your browser and keeps your designs on your computer. No account, no cloud.
Start by dragging shapes together, and switch to the full tools when a design needs them. It is one app and one file: nothing is
converted, and you can switch back at any time.

## Two ways to work

### Basic: drag, drop, done

Shapes, holes and groups. Pull a shape in, drag its knobs or type a size, turn it into a hole, group.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/basic-dark.png">
  <img src="docs/images/basic-light.png" alt="A robot built from simple shapes in Basic mode">
</picture>

### Advanced: a design you can still change tomorrow

Every step stays in the feature list. Open one, change a number, and everything after it follows: widen a plate inside a finished
group and its rounded corners move along. If a step no longer fits, it is marked and explained, never silently guessed.

## What it does today

- **Exact geometry.** Curves are real curves, not strips of triangles, thanks to the OpenCascade kernel.
- **Shapes:** box, cylinder, sphere, cone, ring and text, solid or as a hole.
- **Combine:** group, subtract, intersect, and ungroup again whenever you like.
- **Rounded and chamfered edges,** all at once or picked one by one.
- **Arrange:** move, rotate, mirror, align, place on the ground, workplane on any face, ruler, snapping.
- **Export** to STEP, STL, 3MF, OBJ and GLB. **Import** STL, 3MF, OBJ and GLB.
- **Undo, autosave and previews,** in light, dark or black, with the accent colour you like.

## What comes next

TinkerShape is young. These are planned and **not there yet**:

1. Sketches with constraints and dimensions
2. Extrude and revolve, also from a face
3. Shell and draft, sweep and loft, patterns
4. Rolling back and reordering the feature list, variables
5. Assemblies and drawings

## Get started

You need [Node.js](https://nodejs.org) 22.12 or newer.

**Ready to run:** download the zip from [Releases](https://github.com/thmsklg/tinker-shape/releases), unpack it, and start
`start.cmd` (Windows) or `./start.sh` (macOS, Linux). Then open http://localhost:8080.

**From the source:**

```sh
git clone https://github.com/thmsklg/tinker-shape.git
cd tinker-shape
npm install
npm run dev
```

Then open http://localhost:5173. To look around, open a file from [`examples`](examples) with the button at the top right.

<details>
<summary><b>With Docker</b></summary>

```sh
docker compose -f docker/compose.yaml up -d --build
```

Then open http://localhost:8080. Designs and settings are files in the `tinker-shape-data` volume and survive updates. There is no
login, so the port is only open to your own computer.

| To | Run |
| --- | --- |
| Update after `git pull` | `docker compose -f docker/compose.yaml up -d --build` |
| See the logs | `docker compose -f docker/compose.yaml logs` |
| Stop, keeping your data | `docker compose -f docker/compose.yaml down` |

Adding `-v` to `down` also deletes all designs. To keep the files in a folder instead, replace `data:/data` in
`docker/compose.yaml` with for example `./data:/data`. Create the folder first; user id 1000 must be able to write to it.

</details>

## Your designs

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/start-dark.png">
  <img src="docs/images/start-light.png" alt="The start page with a preview of every design">
</picture>

Designs are saved as you work. With `npm run dev` they live in the browser's storage, where clearing the site's data deletes them.
The release and the Docker image keep them as files. To move or share a design, save it as a `.tshape.json` file and open it
elsewhere. Projects from Thinker CAD (`.tcad.json`) open too.

## Controls

Press **?** in the app for the whole list. The keys are Onshape's wherever it has the same tool.

| Input | Action |
| --- | --- |
| Drag empty space, middle-drag, wheel | Turn, move and zoom the view |
| Click a side of the cube, Shift+1 to Shift+7 | Look from that side |
| F, Z, Shift+Z | Fit the design in the view, zoom out, zoom in |
| Click, Shift+click | Select a shape, several shapes |
| Click empty space, Esc | Deselect |
| T, R | Move, rotate |
| Shift+M, L | Mirror, align |
| W, [ or M | Workplane, ruler |
| Shift+F | Round or chamfer single edges (Advanced) |
| D, H | Place on the ground, switch between solid and hole |
| Arrow keys | Nudge; with Shift ten times as far, with Alt up and down. With nothing selected: turn the view |
| Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+D | Cut, copy, paste, duplicate |
| Shift+N | Rename the selected part |
| Ctrl+G, Ctrl+Shift+G | Group, ungroup |
| Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z | Undo, redo |
| Ctrl+B | Show or hide the left panel |

## Contributing

[AGENTS.md](AGENTS.md) explains how the code fits together and the rules it follows, for people and for coding agents alike.
`npm test` runs the unit tests and `npm run test:e2e` the browser tests (outside Windows, first run
`npx playwright install chromium`).

## Credits and licence

TinkerShape started as a fork of [Thinker CAD](https://github.com/DavidGitter/thinker-cad) and still uses its direct editing in the
3D view. It is released under the [MIT licence](LICENSE).

It stands on [OpenCascade](https://dev.opencascade.org) through [occt-wasm](https://www.npmjs.com/package/occt-wasm) (the kernel itself is
LGPL-2.1 with an exception), [Manifold](https://github.com/elalish/manifold), [three.js](https://threejs.org) and
[React](https://react.dev).

TinkerShape is not connected to Autodesk (Tinkercad) or PTC (Onshape); their names only say what it is inspired by.

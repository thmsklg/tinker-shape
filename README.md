<div align="center">

<img src="public/icon.svg" width="72" alt="">

# TinkerShape

**As easy as building blocks, as exact as engineering CAD, and all on your own computer.**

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
- **Shapes:** box, cylinder, sphere, hemisphere, cone, pyramid, triangle, polygon, star, ring, torus and text, solid or as a hole.
- **Threads, nuts and gears** that fit together: metric sizes from M3 to M20 or your own, and gears with straight or slanted teeth.
  Advanced keeps all ready-made shapes in one menu at the end of the toolbar.
- **Sketch extrusion:** drag it onto a flat face of a shape, draw an outline with lines on the grid, and it becomes a shape of its own.
- **Combine:** group, subtract, intersect, and ungroup again whenever you like.
- **Sketches** in Advanced: lines, rectangles, circles and arcs, held together by constraints and dimensions. Trim, extend, offset, round
  a corner, or use the edges of a part. A sketch on a face stays on it, however the part changes.
- **Extrude, revolve, sweep and loft** sketches into a new part, or add it to, cut it out of or overlap it with another.
- **Shell and draft,** and **patterns** in rows, around an axis or mirrored.
- **Variable table:** give a number a name, a type and a description, and type `width / 2` wherever a size, distance or angle goes.
- **A toolbar you arrange yourself:** right-click a tool to hide it, or to move tools and bring hidden ones back.
- **The feature list** can be rolled back to change something earlier, and its steps dragged into another order. A filter finds
  a step by name or type, and an eye hides planes, sketches and parts.
- **Rounded and chamfered edges,** all at once or picked one by one.
- **Arrange:** move, rotate, mirror, align, place on the ground, workplane on any face, ruler, snapping.
- **Export** to STEP, STL, 3MF, OBJ and GLB. **Import** STL, 3MF, OBJ and GLB.
- **On your own server** too, with a password if you like.
- **Undo, autosave and previews,** in light, dark or black, with the accent colour you like.

## What comes next

TinkerShape is young. These are planned and **not there yet**:

1. Assemblies
2. Drawings
3. Variables shared between designs

## Get started

**Windows:** download `TinkerShape.exe` from [Releases](https://github.com/thmsklg/tinker-shape/releases) and double-click it. Nothing else
is needed. It opens in a window of its own, and closing that window ends it. Windows may warn that it does not know the app, because the
file is not signed: choose **More info**, then **Run anyway**.

**macOS and Linux:** install [Node.js](https://nodejs.org) 22.12 or newer, download `TinkerShape.zip` from the same page, unpack it and start
`./start.sh`. Then open http://localhost:8080. It works on Windows too, with `start.cmd`.

A release marked **Pre-release** is a preview: it has the newest changes, but has been tried less.

**From the source**, with Node.js:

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

Then open http://localhost:8080. Designs and settings are files in the `tinker-shape-data` volume and survive updates. The port
is only open to your own computer until you change that, as below.

| To | Run |
| --- | --- |
| Update after `git pull` | `docker compose -f docker/compose.yaml up -d --build` |
| See the logs | `docker compose -f docker/compose.yaml logs` |
| Stop, keeping your data | `docker compose -f docker/compose.yaml down` |

Adding `-v` to `down` also deletes all designs. To keep the files in a folder instead, replace `data:/data` in
`docker/compose.yaml` with for example `./data:/data`. Create the folder first; user id 1000 must be able to write to it.

**For other computers, with a password.** Create a file `docker/.env`, then run the first command again:

```sh
PASSWORD='a long one that you use nowhere else'
ADDRESS=0.0.0.0
```

`PASSWORD` turns the login on, and `ADDRESS` lets other computers reach the server. Do not set the address alone, or everyone in your
network can read and delete your designs. Everyone who has the password sees the same designs. A login lasts 30 days; a new password
ends all of them. Delete the file to go back.

The password travels unencrypted over plain HTTP. At home that may do; to reach the server from the internet, put a reverse proxy with
HTTPS in front of it (Caddy, Traefik, nginx) and leave `ADDRESS` out if the proxy runs on the same computer. The proxy has to pass on
`X-Forwarded-Proto`.

`TinkerShape.zip` knows the same `PASSWORD`, as an environment variable. Its address is called `HOST` there.

</details>

## Your designs

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/start-dark.png">
  <img src="docs/images/start-light.png" alt="The start page with a preview of every design">
</picture>

Designs are saved as you work. With `npm run dev` they live in the browser's storage, where clearing the site's data deletes them.
The release and the Docker image keep them as files; on Windows they are in `%LOCALAPPDATA%\TinkerShape`. To move or share a design, save it as a `.tshape.json` file and open it
elsewhere. Projects from Thinker CAD (`.tcad.json`) open too.

## Controls

Press **?** in the app for the whole list.

| Input | Action |
| --- | --- |
| Drag empty space, middle-drag, wheel | Turn, move and zoom the view |
| Click a side of the cube, Shift+1 to Shift+7 | Look from that side |
| F, Z, Shift+Z | Fit the design in the view, zoom out, zoom in |
| Click, Shift+click | Select a shape, several shapes |
| Drag Sketch extrusion onto a flat face | Draw an outline there; **Create** makes the shape |
| Shift+drag from empty space | Select every shape the rectangle touches |
| Click empty space, Esc | Deselect |
| T, R | Basic: show or hide the arrows, the rings. Advanced: transform the selected part with them |
| Drag a ring | Turn in the steps chosen below the view; pulled outwards, by single degrees. Click an angle to type it |
| Shift+M, L | Mirror, align |
| [ or M, W | Ruler, workplane (W only in Basic) |
| Shift+F | Round or chamfer single edges (Advanced) |
| D, H | Place on the ground, switch between solid and hole |
| Arrow keys | Turn the view, with Shift by 90°, with Ctrl a little |
| Arrow keys with a shape selected (Basic) or a transform open (Advanced) | Nudge; with Shift ten times as far, with Alt up and down |
| Shift+S, Shift+E, Shift+W | Sketch, extrude, revolve (Advanced) |
| In a sketch: L, G, R, C, A, D | Line, rectangle from a corner or the middle, circle, arc, dimension |
| In a sketch: M, X, O, Shift+F | Trim, extend, offset, round a corner |
| In a sketch: U | Use an edge of a part |
| In a sketch: I, H, V, B, Shift+L, E, T, Q | Coincident, horizontal, vertical, parallel, perpendicular, equal, tangent, construction line |
| Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+D | Cut, copy, paste, duplicate |
| Shift+N | Rename the selected part |
| Ctrl+G, Ctrl+Shift+G | Group, ungroup |
| Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z | Undo, redo |
| P, Shift+H | Show or hide the planes, the sketches (Advanced) |
| Y, Shift+I, Shift+Y | Hide the selected parts, show only those, show all parts (Advanced) |
| N | Look straight at the sketch or the selected plane, again from behind (Advanced) |
| Enter | Apply what is picked, or close the dialog (Advanced) |
| Ctrl+B | Show or hide the left panel |
| Button at the right below the view | Show or hide the properties (Basic) |

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers branches, pull requests and releases, and [AGENTS.md](AGENTS.md) how the code fits together.

## Credits and licence

TinkerShape started as a fork of [Thinker CAD](https://github.com/DavidGitter/thinker-cad) and still uses its direct editing in the
3D view. It is released under the [MIT licence](LICENSE).

It stands on [OpenCascade](https://dev.opencascade.org) through [occt-wasm](https://www.npmjs.com/package/occt-wasm) (the kernel itself is
LGPL-2.1 with an exception), FreeCAD's PlaneGCS through [planegcs](https://www.npmjs.com/package/@salusoft89/planegcs) (LGPL-2.0 or later),
[Manifold](https://github.com/elalish/manifold), [three.js](https://threejs.org) and
[React](https://react.dev).

TinkerShape is an independent project. It is not connected to or endorsed by Autodesk, the maker of Tinkercad, or PTC, the maker of Onshape.

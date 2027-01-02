<div align="center">

<img src="public/icon.svg" width="96" alt="">

# TinkerShape

**As easy as building blocks, as exact as engineering CAD, and all on your own computer.**

[Download](https://github.com/thmsklg/tinker-shape/releases) · [Run it on a server](docs/server.md) · [Contribute](CONTRIBUTING.md)

[![CI](https://github.com/thmsklg/tinker-shape/actions/workflows/ci.yml/badge.svg)](https://github.com/thmsklg/tinker-shape/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-6db25a)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/advanced-dark.png">
  <img src="docs/images/advanced-light.png" alt="A bearing bracket in Advanced mode, with its feature list, the settings of the open feature and the view cube">
</picture>

</div>

TinkerShape is a free, open-source app for designing 3D parts. Drag shapes together for a quick print, or build a precise part step by
step. There is no account and no cloud: your designs stay with you.

## Start simple, go as deep as you need

**Basic** is for getting something done. Pull in a shape, drag it to size, cut holes with other shapes, group, print.

**Advanced** is for parts that have to fit. Draw sketches with dimensions, extrude them, round their edges. Every step stays in a list, so
you can change a number from the beginning and the rest follows.

Both open the same design, and you can switch between them at any time.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/basic-dark.png">
  <img src="docs/images/basic-light.png" alt="A robot built from simple shapes in Basic mode">
</picture>

## What you can do

- **Build with ready-made shapes,** from boxes and text to threads, nuts and gears that fit together.
- **Draw your own** with sketches that keep their dimensions, then extrude, revolve, sweep or loft them.
- **Finish parts** with fillets, chamfers, shells, drafts and patterns.
- **Change your mind.** Go back to any step, or name a number once and use it everywhere.
- **Print or pass it on.** Export STEP, STL, 3MF, OBJ and GLB, and bring in STL, 3MF, OBJ and GLB.

TinkerShape is young. Assemblies and drawings come next.

## Get it

**Windows:** download `TinkerShape.exe` from [Releases](https://github.com/thmsklg/tinker-shape/releases) and double-click it. The file is
not signed, so Windows may warn you the first time: choose **More info**, then **Run anyway**.

**macOS and Linux:** install [Node.js](https://nodejs.org) 22.12 or newer, download `TinkerShape.zip` from the same page, unpack it and run
`./start.sh`. Then open http://localhost:8080.

**On a server,** for all your devices: [with Docker, and a password if you like](docs/server.md).

Not sure where to begin? Open one of the [examples](examples) with the button at the top right.

## Contributing

Ideas, bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to run TinkerShape from the source, and
[AGENTS.md](AGENTS.md) how the code fits together.

## Credits and licence

TinkerShape is released under the [MIT licence](LICENSE). It started as a fork of
[Thinker CAD](https://github.com/DavidGitter/thinker-cad), whose projects (`.tcad.json`) it still opens, and it stands on
[OpenCascade](https://dev.opencascade.org) through [occt-wasm](https://www.npmjs.com/package/occt-wasm) (the kernel is LGPL-2.1 with an
exception), FreeCAD's PlaneGCS through [planegcs](https://www.npmjs.com/package/@salusoft89/planegcs) (LGPL-2.0 or later),
[Manifold](https://github.com/elalish/manifold), [three.js](https://threejs.org) and [React](https://react.dev).

TinkerShape is an independent project. It is not connected to or endorsed by Autodesk, the maker of Tinkercad, or PTC, the maker of Onshape.

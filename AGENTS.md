# Knubbel: instructions for agents

A CAD app that runs on the user's own computer: direct modelling (drag shapes, solid and hole, group) on top of
engineering foundations (exact geometry, a design that stays changeable). When the two pull apart, keep the direct way in
front and the precise way one click behind it.

Read [CONTRIBUTING.md](CONTRIBUTING.md) first: branches, commits, pull requests and releases.
The maintainer's own agents also follow `docs/github.md` in app-kit, which holds these rules for all of their repos.

## Always

- Work on a branch from the latest `main`, never on `main`. One topic per branch, and never combine open branches.
- Commit, push, open or merge a pull request only when the user asks for it.
- A pull request that changes how something looks has screenshots in its description, beside the point each one shows. Take them from
  the running app with an example design, look at them yourself first, and upload them with `gh pr create --attach`.
- Say what you did not check.
- Do not name other CAD products in the app, the code, commits, pull requests or release notes: say what Knubbel does instead. The
  only place for them is the note in the README that it is independent of them.

## If you change this, also do that

A change is not finished until its row is done, in the same pull request.

| You changed | Also do |
| --- | --- |
| How something looks | Look at it in dark and light, in Basic and Advanced, and in a narrow window. Run `npm run pictures` if the README shows it. |
| Something only Knubbel has in its interface | Update `docs/interface.md`. |
| The file format | Raise `VERSION` in `serializer.ts`, read the older one, and test that an old file still opens. |
| A kind of feature | Follow the list under "Rules that keep a design changeable". |
| What a user can do | Check that the README is still true. It sells the app in a minute of reading: add only what a newcomer would pick Knubbel for, and never keys or a full list of functions. Keys belong in `app/shortcuts.ts`, which makes the list in the app. |
| How the server is run | Update `docs/server.md`. |
| The kit | Not here: change app-kit, then run its `update-apps.py`. |

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | The app on http://localhost:5173, saving in the browser |
| `npx tsc --noEmit` | Type check |
| `npm test` | Unit tests, with the real geometry kernels (a few seconds) |
| `npm run test:e2e` | Browser tests, in Edge on Windows, in Playwright's Chromium elsewhere |
| `npm run build` | Type check and build into `dist/` |
| `npm run build:windows` | Builds `dist-windows/Knubbel.exe`, on Windows only |
| `npm run test:windows` | Starts that file without a visible window and makes a design in it |
| `npm run pictures` | Retakes the README's pictures, needed after a visible change |

Run the type check and the unit tests after every change, and the browser tests after a change to the editor or interface.

## How it fits together

```
document  →  recipe  →  worker: Evaluator  →  triangles, normals, edges  →  scene
```

| Folder | What it holds | May use |
| --- | --- | --- |
| `src/document/` | The design: types, features, and pure functions that change it | nothing else here |
| `src/geometry/` | Turns recipes into shapes, in a web worker | `document` |
| `src/geometry/exact/` | The exact kernel (OpenCascade): faces with names, booleans, edges | `document` |
| `src/geometry/mesh.ts` | The mesh kernel (Manifold), for imported models only | `document` |
| `src/sketch/` | Drawing, constraints and dimensions, and the solver (PlaneGCS) that keeps them true | `document` |
| `src/state/` | Stores: the document with undo, the editor's selection and mode, the look | `document` |
| `src/storage/` | Saving, in the browser or through `docker/serve.mjs` | `state`, `document` |
| `src/app/` | What the user can do (`actions.ts`, `files.ts`), shortcuts, routes | all of the above |
| `src/editor/` | The 3D view. `SceneController` handles the pointer; every kind of handle is its own class | all of the above |
| `src/components/` | The interface around the view | all of the above |
| `src/kit/` | Copies of app-kit. Never edit them here | nothing |
| `docker/` | The server: `serve.mjs` does the work, `login.mjs` guards it with a password if one is set, `server.mjs` starts it in the image and the zip. Everything else for Docker is here too, and nothing of it in the root | nothing |
| `windows/` | `Knubbel.exe`: Node, the server and the built app in one file, shown in an Edge window | `docker/serve.mjs` |
| `examples/` | Designs to open and try; a test checks that they still work | |

## Basic and Advanced

The switch in the toolbar (`advanced` in `state/lookStore.ts`) decides how much is shown, never what a design can hold.

- **Basic** is the default and stays simple: shapes, holes, groups, moving, aligning, one rounding for all edges. Nothing about
  features or sketches ever shows up here.
- **Advanced** is laid out like professional parametric CAD: planes and features in the order they were made on the left with the
  parts below, tools in a row across the top, a dialog for the open feature over the view, the view cube at the top right. New CAD
  tools go here. Use the short names and keys that are common in CAD (Front, Sketch 1, Fillet), and app-kit for the look. Never
  copy another product's icons, colours or texts.

A design made in Advanced must open, look and move the same in Basic, so never fork the document, the engine or the file format by
mode.

Planned, in this order: tabs along the bottom for assemblies and drawings, then variables shared between designs. Do not add buttons for what does not work yet.

## Rules that keep a design changeable

- **The document holds intent, never results.** It stores "a box this big, rounded here", not triangles. Anything that can be
  worked out from it is worked out.
- **The document is immutable.** Change it only through `commit()` or `change()` in `app/commit.ts` with a function that returns a new
  one. They work out formulas, draw sketches anew and measure what has gone out of date, all before anything is shown.
- **What only the kernel can tell is stored with a note of what it was measured from** (`of`): the size of a group or a sweep, the place
  of a face. `document/settle.ts` measures it again when that changes. A new kind of feature with such a value has to be added there.
- **A used edge is a curve that cannot be moved** (`document/usedEdges.ts`). It is read from the part as it was at the sketch's step, so
  later steps never change it, and the solver fits the rest of the sketch to it.
- **A body is stored where it was before a group took it in.** So a step never depends on a later one, and rolling back is only a shorter
  list; the steps after the bar are `later` in the document store. Saving needs all of them, but not a
  drawing for the Sketch extrusion shape that is not finished: use `docToSave`.
- **A formula is kept beside the number it gives,** so the geometry only ever sees numbers (`document/variables.ts`).
- **A feature only refers to earlier ones, by id.** Bodies taken into a group stay in the list and can still be changed.
- **What is made from a sketch follows it.** It stores only what was done to it since; `indexOf` in `document/features.ts` works out where it
  stands. Read bodies through `visibleBodies` or `findBody`, never straight from `doc.features`.
- **Edges are named by the two faces that meet there**, and faces by the feature that made them (`EdgeRef`). Never store an index
  into the kernel's faces or edges: it means something else after the next change.
- **Never guess.** When an edge cannot be found, leave the feature out and report it as a `Problem`; the body stays visible.
- A new kind of feature needs: a type in `document/types.ts`, a step in `Evaluator`, names for the faces it makes, a row in
  the feature list, settings in the feature dialog, and a test that changes something *before* it and checks that it still holds.

## Geometry

- Units are millimetres, Z is up, rotations are degrees in the order of `ROTATION_ORDER`.
- Shapes from OpenCascade live in WebAssembly memory. Make them inside `scoped()`, which frees all but the result; a test
  checks that nothing piles up.
- Exact bodies become triangles only in `tessellate()` and when combined with an imported mesh. STEP export needs exact bodies.
- The kernels are pinned: a new version of `occt-wasm` can name or order things differently. Update it on its own, with all tests.

## Interface

- The look comes from app-kit, a private repo the maintainer's apps share. Import controls only from `src/kit/react/kit.tsx`. If one is
  missing, add it to app-kit first and copy it over. No Tailwind, no other icon set, no colours of the app's own.
- `docs/interface.md` lists what Knubbel adds to the kit, and why.
- Plain words, British spelling. A control says what it does; a problem says what is wrong and never shows a kernel message.

## Style

- Comments say why, in plain words, and only where the code cannot.
- One home for each rule, conversion and limit; named constants for numbers.
- Tests describe what the user gets, not how the code does it.

## Files from earlier versions

Projects saved by Thinker CAD, which this app started from, still open (`document/legacy.ts`).

The app was called TinkerShape until January 2027. Places that hold people's designs keep that name on purpose, or they would be lost: the
browser's storage, the Docker volume, and the data folder of whoever already has one. Files that say `tinker-shape` still open.

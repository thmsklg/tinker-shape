# What TinkerShape adds to app-kit

Rules and controls come from app-kit, the UI kit that all of the maintainer's apps share (`docs/patterns.md` there). This page lists only what no other app
has. All of it is in `src/app.css`, with a `ts-` prefix.

| Part | Where | Notes |
| --- | --- | --- |
| Selected shape | `editor/BodyViews.ts` | Its edges are drawn in the accent. The kit marks a choice in grey, but grey cannot be seen on shapes of every colour. |
| Size knobs | `editor/SizeHandles.ts` | White dots, 14 px, 20 px to hit. Hidden while rotating, where they would cover the rings. |
| Sizes on the shape | `editor/SizeHandles.ts` | A click turns one into a field. Enter applies, Esc goes back, a click elsewhere applies. |
| Edge picking | `editor/EdgePicker.ts` | Edges are thicker while they can be picked; the picked ones and the one under the pointer are in the accent. |
| Mirror and align buttons | `editor/AxisButtons.ts` | Float around the selection, on the sides that face the camera. |
| Feature list | `components/FeatureList.tsx` | Advanced only. The kit's sidebar rows, in the order the features were made, with the planes first and the parts below. A red triangle marks a feature that could not be applied. |
| Feature dialog | `components/FeatureDialog.tsx` | Advanced only. Floats at the view's top left, one feature at a time. Changes apply straight away; the tick closes it. |
| Shortcuts | `app/shortcuts.ts` | One table holds every key; tooltips and the list (**?**, or in the settings) are made from it. Keys are Onshape's where it has the same tool. |
| Left panel | `components/StatusBar.tsx` | The button at the left of the status bar, or Ctrl+B, puts it away. The choice is kept. |
| View cube | `editor/ViewCube.ts` | Turns with the camera. A click on a side looks from there. |
| Shape colours | `components/Inspector.tsx` | Colours of the user's own shapes, so not tokens. |

The 3D view has no background of its own: the panel behind it shows through, so it follows every theme and style. Grid and lines
read their colours from the tokens (`editor/colours.ts`).

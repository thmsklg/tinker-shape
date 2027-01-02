# What Knubbel adds to app-kit

Rules and controls come from app-kit, the UI kit that all of the maintainer's apps share (`docs/patterns.md` there). This page lists only what no other app
has. All of it is in `src/app.css`, with a `ts-` prefix.

| Part | Where | Notes |
| --- | --- | --- |
| Selected shape | `editor/BodyViews.ts` | Its edges are drawn in the selection colour. The kit marks a choice in grey, but grey cannot be seen on shapes of every colour. |
| Size knobs | `editor/SizeHandles.ts` | White dots, 14 px, 20 px to hit. Hidden while turning, like the sizes, where they would cover the rings. |
| Sizes on the shape | `editor/SizeHandles.ts` | A click turns one into a field. Enter applies, Esc goes back, a click elsewhere applies. |
| Edge picking | `editor/EdgePicker.ts` | Edges are thicker while they can be picked; the picked ones and the one under the pointer are in the selection colour. |
| Selecting an area | `editor/SceneController.ts` | The kit's marquee, with Ctrl or Shift from empty space, as a plain drag turns the view. Adds every shape it touches to the selection. |
| Mirror and align buttons | `editor/AxisButtons.ts` | Float around the selection, on the sides that face the camera. |
| Feature list | `components/FeatureList.tsx` | Advanced only. The kit's sidebar rows, in the order the features were made, with the default geometry first. The parts have a pane of their own at the bottom. A feature that could not be applied is red, with a triangle. Rows can be dragged; a right click has the same and more as a menu. |
| Default geometry | `components/DefaultGeometry.tsx`, `editor/DefaultPlanes.ts` | Advanced only. The origin and the Top, Front and Right planes, outlined in the view with their name in a corner. In the selection colour while selected or pointed at, in the list or in the view. A plane's edge and name can be clicked; to start a sketch, all of it. |
| Eye | `components/ListEntry.tsx` | At the end of a row that is pointed at, or whose plane, sketch or part is hidden. Only changes the view: nothing of it is saved, exports have everything, and Basic shows every part. |
| Filter | `components/FeatureList.tsx` | Above the features. Finds steps, planes and parts by name or type and marks the letters. While it is on, steps cannot be dragged. |
| Grid | `app/showing.ts` | Always in Basic. In Advanced only in a sketch, or while the workplane is on a face, as the planes show where things are; a switch in the settings brings it back. |
| Roll back bar | `components/FeatureList.tsx` | A line after the last step that is shown, 12 px to hit. Steps after it are faint; a click on one rolls forward to it. |
| Variable table | `components/VariableTable.tsx` | Advanced only, on the right; the button at the right of the status bar opens it. The last row makes a new variable. |
| Arranging a toolbar | `components/ToolGroups.tsx` | From a right click on a tool, or the settings. Tools get a dashed edge and can be dragged, also onto the line of hidden ones below. Basic, Advanced and sketching each keep their own layout. |
| Saved | `components/Toolbar.tsx` | An icon beside the design's name; only a failure is written out. The app's own name is in the window's title, not in the bar. |
| Compact | `app.css`, at the end | The style the app starts with. Only there are panels flat, entries 24 px high and tools parted by lines; the other styles keep the kit's spacing. |
| Formulas | `components/FormulaField.tsx` | The kit's field, showing the formula, with the result as its tooltip. Basic shows only the number. |
| Using edges | `editor/EdgePicker.ts` | In a sketch, the part under the pointer shows its edges like when they are rounded; a click draws one into the sketch. |
| Selecting faces | `editor/FaceMarks.ts` | Advanced only. A click selects one face of a part, filled and outlined; the one under the pointer is fainter. Ctrl adds more of the same part, a double click selects the whole part, and dragging still moves it. Sketch, Shell and Draft start with what is selected. Imported models have no faces and are selected whole. |
| Selection colour | `state/lookStore.ts`, `components/Settings.tsx` | What is selected or pointed at in the 3D view has a colour of its own, yellow at first, so that it stands out from the parts whatever the accent is. The settings offer the kit's accents or any colour. |
| Move and turn handles | `editor/SceneController.ts`, `editor/RotationRings.ts` | three.js' arrows, and a ring for each axis. Both use the red, green and blue that are common for X, Y and Z, so not tokens, and the selection colour while in use. A ring turns in the steps chosen in the status bar. A second ring appears around it while it is held; out there it goes by single degrees. The angles beside them become a field with a click, like the sizes. Off in Basic until Move or Rotate is pressed; in Advanced only while a transform is open. |
| Open sketch | `editor/SketchPad.ts` | Advanced only. Lines and points in the text colour, above the parts; what is picked or under the pointer is in the selection colour, construction lines are dashed. Its tools take the place of the modelling tools. |
| Sketch extrusion | `components/ShapeSketch.tsx` | Both modes. The last entry of the shapes, dragged onto a flat face. The feature dialog's frame with only what is needed to draw an outline; the parts are faded meanwhile, and Basic's tools are put away. |
| Dimensions in a sketch | `editor/SketchPad.ts` | The same labels as the sizes on a shape. A click turns one into a field. |
| Feature dialog | `components/FeatureDialog.tsx` | Advanced only. Floats at the view's top left, one feature at a time. Changes apply straight away; the tick closes it. |
| Shortcuts | `app/shortcuts.ts` | One table holds every key; tooltips and the list (**?**, or in the settings) are made from it. Keys follow what is common in CAD. |
| Left panel | `components/StatusBar.tsx` | The button at the left of the status bar, or Ctrl+B, puts it away. The choice is kept. |
| Properties panel | `components/StatusBar.tsx` | Basic only. The button at the right of the status bar puts it away. The choice is kept. |
| Login | `components/LoginScreen.tsx` | Only on a server with a password. A screen of its own over everything, with the kit's card, field and button. If a login runs out, the open design stays as it is behind it. |
| User menu | `components/UserMenu.tsx` | At the end of the top bar, only on a server with a password. Holds Log out. |
| View cube | `editor/ViewCube.ts` | Turns with the camera. A click on a side looks from there. |
| View menu | `components/ViewMenu.tsx`, `editor/appearance.ts` | The button with a small cube and an arrow, below the view cube, in Basic and Advanced. Isometric, perspective, and how shapes are drawn: shaded with or without edges, x-ray, only lines. The choice is kept with the look, never in a design, and exports and previews ignore it. In x-ray and lines, the lines are in the text colour. |
| Update | `components/UpdateDialog.ts` | In `Knubbel.exe` only. A dialog offers a newer version once after each start, on the start page, where nothing is being worked on. A tick in it is for not being asked about that version again. The settings have it too, and choose stable versions, previews as well, or none. |
| Shape colours | `components/Inspector.tsx` | Colours of the user's own shapes, so not tokens. |

The 3D view has no background of its own: the panel behind it shows through, so it follows every theme and style. Grid and lines
read their colours from the tokens (`editor/colours.ts`).

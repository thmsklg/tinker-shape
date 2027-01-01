import { choosePlane } from '../app/showing';
import { sketchOn } from '../app/sketching';
import { Icon, Section } from '../kit/react/kit';
import { isShown, ORIGIN, PLANES, useEditor } from '../state/editorStore';
import { Found, ListEntry } from './ListEntry';

/** What every design starts with. Pointing at a row lights it up in the view. */
export function DefaultGeometry({ filter, matches }: { filter: string; matches(name: string, type: string): boolean }) {
  const editor = useEditor();
  const { workplane, mode, hovered, set } = editor;
  const pointing = (name: string) => ({
    onPointerEnter: () => set({ hovered: name }),
    onPointerLeave: () => set({ hovered: undefined }),
  });
  const planes = PLANES.filter((p) => matches(p.name, 'Plane'));
  const hasOrigin = matches(ORIGIN, ORIGIN);
  if (!planes.length && !hasOrigin) return null;
  return (
    <Section title="Default geometry">
      <div className="ts-list ts-geometry" data-testid="default-geometry">
        {hasOrigin && (
          <ListEntry id={ORIGIN} name={ORIGIN} isOn={isShown(editor, ORIGIN)}>
            <div className="side-item ts-feature ts-fixed" {...pointing(ORIGIN)}>
              <Icon name="origin" />
              <Found name={ORIGIN} filter={filter} />
            </div>
          </ListEntry>
        )}
        {planes.map(({ name, plane }) => (
          <ListEntry key={name} id={name} name={name} isOn={isShown(editor, name)}>
            <button
              className={`side-item ts-feature${workplane === plane ? ' on' : ''}${hovered === name ? ' ts-hovered' : ''}`}
              aria-pressed={workplane === plane}
              title="Sketches and new shapes go on the plane that is selected"
              onClick={() => (mode === 'plane' ? void sketchOn(plane) : choosePlane(plane))}
              {...pointing(name)}
            >
              <Icon name="plane" />
              <Found name={name} filter={filter} />
            </button>
          </ListEntry>
        ))}
      </div>
    </Section>
  );
}

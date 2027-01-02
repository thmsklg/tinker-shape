import { keysFor } from '../app/shortcuts';
import { chooseShading, switchPerspective } from '../app/showing';
import { Icon, MenuButton } from '../kit/react/kit';
import type { MenuItem } from '../kit/react/ui';
import { useEditor } from '../state/editorStore';
import { useLook, type Shading } from '../state/lookStore';

const look = () => useLook.getState();

const style = (shading: Shading, label: string, title: string, kbd?: string): MenuItem => ({
  label,
  title,
  kbd,
  checked: () => look().shading === shading,
  toggle: () => chooseShading(shading),
});

const ITEMS: MenuItem[] = [
  { label: 'Isometric', icon: 'box', kbd: keysFor('isometric'), run: () => useEditor.getState().view?.setView('isometric') },
  '-',
  {
    label: 'Perspective',
    title: 'Things further away look smaller. Without it, parallel edges stay parallel and sizes can be compared.',
    kbd: keysFor('perspective'),
    checked: () => look().perspective,
    toggle: switchPerspective,
  },
  { header: 'Shapes' },
  style('edges', 'Shaded with edges', 'Filled, with a line along every edge.'),
  style('plain', 'Shaded', 'Filled, without lines. What is selected keeps them.'),
  style('xray', 'X-ray', 'See-through, so holes and parts inside show.', keysFor('xray')),
  style('lines', 'Lines only', 'Edges and outlines, as on a drawing. Those behind a shape are hidden.'),
];

/** How the 3D view shows the design. Nothing of it changes the design. */
export const ViewMenu = () => (
  <MenuButton icon="box" label="View" items={ITEMS}>
    <Icon name="down" />
  </MenuButton>
);

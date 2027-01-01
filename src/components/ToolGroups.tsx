import { useEffect } from 'react';
import { Icon, IconButton, MenuButton, UI } from '../kit/react/kit';
import type { MenuItem } from '../kit/react/ui';
import { useEditor } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { arranged, placed, regrouped, shifted, startsGroup, without, type Bar, type Layout } from '../state/toolbars';

export interface Tool {
  id: string;
  icon: string;
  /** What it does; the part before a colon is its name. */
  label: string;
  on?: boolean;
  disabled?: boolean;
  /** Colour of the icon, for the shapes. */
  color?: string;
  /** What it carries when it is dragged onto the scene. */
  drag?: { type: string; data: string };
  /** A tool either does something or opens a menu. */
  run?(): void;
  items?: MenuItem[];
}

const DRAG_TYPE = 'application/x-tinkershape-tool';
const nameOf = (tool: Tool) => tool.label.split(/:| \(/)[0];

function ToolButton({ tool }: { tool: Tool }) {
  const { icon, label, on, disabled, color, drag, run, items } = tool;
  if (items) return <MenuButton icon={icon} label={label} items={items} />;
  if (!drag) return <IconButton icon={icon} label={label} on={on} disabled={disabled} onClick={run!} />;
  return (
    <button
      className="icon"
      draggable
      aria-label={nameOf(tool)}
      title={label}
      onDragStart={(e) => e.dataTransfer.setData(drag.type, drag.data)}
      onClick={run}
    >
      <span style={{ color }}>
        <Icon name={icon} />
      </span>
    </button>
  );
}

/** A tool while the toolbar is being arranged: it can be dragged, and a click shows where it can go. */
const LooseTool = ({ tool, onClick }: { tool: Tool; onClick(button: HTMLElement): void }) => (
  <button
    className="icon ts-loose"
    draggable
    data-tool={tool.id}
    aria-label={nameOf(tool)}
    title={nameOf(tool)}
    onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, tool.id)}
    onClick={(e) => onClick(e.currentTarget)}
  >
    <span style={{ color: tool.color }}>
      <Icon name={tool.icon} />
    </span>
  </button>
);

/** The tools of one toolbar in their groups, the way the user has arranged them. */
export function ToolGroups({ bar, groups }: { bar: Bar; groups: Tool[][] }) {
  const saved = useLook((s) => s.toolbars[bar]);
  const { customising, set } = useEditor();
  const tools = new Map(groups.flat().map((tool) => [tool.id, tool]));
  const { shown, hidden } = arranged(groups.map((group) => group.map((t) => t.id)), saved);
  const order = shown.flat();
  const save = (layout?: Layout) => useLook.setState((s) => ({ toolbars: { ...s.toolbars, [bar]: layout } }));
  const stop = () => set({ customising: false });

  useEffect(() => {
    if (!customising) return;
    const leave = (event: KeyboardEvent) => {
      // An open menu or dialog takes Esc for itself.
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      set({ customising: false });
    };
    document.addEventListener('keydown', leave);
    return () => document.removeEventListener('keydown', leave);
  }, [customising, set]);

  const menuFor = (id: string): MenuItem[] => [
    { label: 'Move left', icon: 'arrowLeft', disabled: order[0] === id, run: () => save(shifted(shown, id, -1)) },
    { label: 'Move right', icon: 'arrowRight', disabled: order.at(-1) === id, run: () => save(shifted(shown, id, 1)) },
    {
      label: startsGroup(shown, id) ? 'Join with the group before' : 'Start a new group here',
      disabled: order[0] === id,
      run: () => save(regrouped(shown, id)),
    },
    '-',
    { label: 'Hide', run: () => save(without(shown, id)) },
  ];

  const openMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    const slot = (event.target as Element).closest<HTMLElement>('[data-tool]');
    const tool = slot && tools.get(slot.dataset.tool!);
    const anchor = slot?.matches('button') ? slot : slot?.querySelector('button');
    if (!tool || !anchor) return;
    UI.menu(anchor, [
      { label: `Hide ${nameOf(tool)}`, run: () => save(without(shown, tool.id)) },
      { label: 'Arrange the toolbar', run: () => set({ customising: true }) },
    ]);
  };

  if (!customising) {
    return (
      <div className="ts-toolbar" onContextMenu={openMenu}>
        {shown.map((group) => (
          <div key={group[0]} className="ts-tools">
            {group.map((id) => (
              <span key={id} className="ts-slot" data-tool={id}>
                <ToolButton tool={tools.get(id)!} />
              </span>
            ))}
          </div>
        ))}
      </div>
    );
  }

  const drop = (event: React.DragEvent) => {
    const id = event.dataTransfer.getData(DRAG_TYPE);
    if (!tools.has(id)) return;
    event.preventDefault();
    const target = event.target as Element;
    if (target.closest('.ts-hidden-tools')) return save(without(shown, id));
    const beside = target.closest<HTMLElement>('[data-tool]');
    if (!beside) return save(placed(shown, id));
    const { left, width } = beside.getBoundingClientRect();
    save(placed(shown, id, beside.dataset.tool, event.clientX > left + width / 2));
  };
  return (
    <div
      className="ts-toolbar"
      onDragOver={(e) => e.dataTransfer.types.includes(DRAG_TYPE) && e.preventDefault()}
      onDrop={drop}
    >
      {shown.map((group) => (
        <div key={group[0]} className="ts-tools">
          {group.map((id) => (
            <LooseTool key={id} tool={tools.get(id)!} onClick={(button) => UI.menu(button, menuFor(id))} />
          ))}
        </div>
      ))}
      <div className="ts-hidden-tools" role="group" aria-label="Hidden tools">
        <span className="hint">
          {hidden.length ? 'Hidden, click to add:' : 'Drag tools to another place, or down here to hide them. Click one for more.'}
        </span>
        <div className="ts-tools">
          {hidden.map((id) => (
            <LooseTool key={id} tool={tools.get(id)!} onClick={() => save(placed(shown, id))} />
          ))}
        </div>
        <span className="ts-spring" />
        <button className="small" disabled={!saved} onClick={() => save()}>Reset</button>
        <button className="small primary" onClick={stop}>Done</button>
      </div>
    </div>
  );
}

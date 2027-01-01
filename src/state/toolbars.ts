/** Which tools a toolbar shows, in which order, and which of them stand together. Each tool by its id. */
export type Layout = string[][];

/** The toolbars that can be arranged, each on its own. */
export type Bar = 'basic' | 'advanced' | 'sketch';

const tidy = (layout: Layout) => layout.filter((group) => group.length);

export const without = (layout: Layout, id: string): Layout => tidy(layout.map((group) => group.filter((t) => t !== id)));

const isLayout = (value: unknown): value is Layout =>
  Array.isArray(value) && value.every((group) => Array.isArray(group) && group.every((id) => typeof id === 'string'));

/** What to show and what is hidden. A saved layout can be from another version, so it may name tools there are not. */
export function arranged(standard: Layout, saved?: unknown): { shown: Layout; hidden: string[] } {
  const known = new Set(standard.flat());
  const shown = isLayout(saved) ? tidy(saved.map((group) => group.filter((id) => known.delete(id)))) : standard;
  return { shown, hidden: shown === standard ? [] : [...known] };
}

/** Puts a tool beside another one and into its group, or at the end. */
export function placed(layout: Layout, id: string, beside?: string, after = false): Layout {
  if (id === beside) return layout;
  const rest = without(layout, id);
  const at = rest.findIndex((group) => beside !== undefined && group.includes(beside));
  if (at < 0) return rest.length ? rest.with(-1, [...rest.at(-1)!, id]) : [[id]];
  return rest.with(at, rest[at].toSpliced(rest[at].indexOf(beside!) + (after ? 1 : 0), 0, id));
}

/** One place to the left (-1) or right (1). At the edge of its group it goes into the next one. */
export function shifted(layout: Layout, id: string, by: -1 | 1): Layout {
  const all = layout.flat();
  const next = all[all.indexOf(id) + by];
  if (next === undefined) return layout;
  const isTogether = layout.some((group) => group.includes(id) && group.includes(next));
  return placed(layout, id, next, isTogether === (by === 1));
}

export const startsGroup = (layout: Layout, id: string) => layout.some((group) => group[0] === id);

/** Starts a new group at this tool, or joins the group it starts with the one before. */
export function regrouped(layout: Layout, id: string): Layout {
  const at = layout.findIndex((group) => group.includes(id));
  if (at < 0) return layout;
  const split = layout[at].indexOf(id);
  if (split) return layout.toSpliced(at, 1, layout[at].slice(0, split), layout[at].slice(split));
  return at ? layout.toSpliced(at - 1, 2, [...layout[at - 1], ...layout[at]]) : layout;
}

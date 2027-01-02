import { create } from 'zustand';
import { newId } from '../document/factory';
import { fitted, whole } from '../document/rollback';
import { emptyDoc, type Doc, type Feature, type Project } from '../document/types';

const HISTORY_LIMIT = 200;
const COALESCE_MS = 800;

/** A design, as far as it is rolled back, and the steps after that. */
interface Version {
  doc: Doc;
  later: Feature[];
}

interface DocumentState extends Version {
  projectId: string;
  name: string;
  past: Version[];
  future: Version[];
  /** Changes sharing a key in quick succession become a single undo step. */
  lastKey?: string;
  lastTime: number;
  /** Counts calls to `load`, to tell loading a design apart from editing it. */
  loads: number;
  /** Throws if a later step of a design that is rolled back could not follow. */
  apply(change: (doc: Doc) => Doc, coalesceKey?: string): void;
  /** Goes back to before a feature was added, and leaves nothing of it for Undo or Redo. */
  forget(id: string): void;
  /** Shows more or fewer steps, which is no change that could be undone. */
  roll(version: Version): void;
  undo(): void;
  redo(): void;
  load(project: Project): void;
  rename(name: string): void;
}

export const newProject = (name = 'Untitled design'): Project => ({
  id: newId(),
  name,
  updatedAt: Date.now(),
  doc: emptyDoc(),
});

const versionOf = ({ doc, later }: Version): Version => ({ doc, later });

/** The design with all its steps, also while it is rolled back. */
export const wholeDoc = ({ doc, later }: Version): Doc => whole(doc, later);

export const useDocument = create<DocumentState>()((set) => ({
  projectId: newId(),
  name: 'Untitled design',
  doc: emptyDoc(),
  later: [],
  past: [],
  future: [],
  lastTime: 0,
  loads: 0,
  apply: (change, coalesceKey) =>
    set((state) => {
      const doc = change(state.doc);
      if (doc === state.doc) return state;
      const later = fitted(state.later, state.doc, doc);
      const now = Date.now();
      const merge =
        coalesceKey !== undefined &&
        coalesceKey === state.lastKey &&
        now - state.lastTime < COALESCE_MS;
      return {
        doc,
        later,
        past: merge ? state.past : [...state.past, versionOf(state)].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: coalesceKey,
        lastTime: now,
      };
    }),
  forget: (id) =>
    set((s) => {
      const versions = [...s.past, versionOf(s)];
      const first = versions.findIndex((v) => v.doc.features.some((f) => f.id === id));
      return first > 0 ? { ...versions[first - 1], past: versions.slice(0, first - 1), future: [], lastKey: undefined } : s;
    }),
  roll: ({ doc, later }) => set({ doc, later, lastKey: undefined }),
  undo: () =>
    set((s) =>
      s.past.length
        ? {
            ...s.past[s.past.length - 1],
            past: s.past.slice(0, -1),
            future: [versionOf(s), ...s.future],
            lastKey: undefined,
          }
        : s,
    ),
  redo: () =>
    set((s) =>
      s.future.length
        ? {
            ...s.future[0],
            past: [...s.past, versionOf(s)],
            future: s.future.slice(1),
            lastKey: undefined,
          }
        : s,
    ),
  load: (project) =>
    set(({ loads }) => ({
      loads: loads + 1,
      projectId: project.id,
      name: project.name,
      doc: project.doc,
      later: [],
      past: [],
      future: [],
      lastKey: undefined,
    })),
  rename: (name) => set({ name }),
}));

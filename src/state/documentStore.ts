import { create } from 'zustand';
import { newId } from '../document/factory';
import { emptyDoc, type Doc, type Project } from '../document/types';

const HISTORY_LIMIT = 200;
const COALESCE_MS = 800;

interface DocumentState {
  projectId: string;
  name: string;
  doc: Doc;
  past: Doc[];
  future: Doc[];
  /** Changes sharing a key in quick succession become a single undo step. */
  lastKey?: string;
  lastTime: number;
  /** Counts calls to `load`, to tell loading a design apart from editing it. */
  loads: number;
  apply(change: (doc: Doc) => Doc, coalesceKey?: string): void;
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

export const useDocument = create<DocumentState>()((set) => ({
  projectId: newId(),
  name: 'Untitled design',
  doc: emptyDoc(),
  past: [],
  future: [],
  lastTime: 0,
  loads: 0,
  apply: (change, coalesceKey) =>
    set((state) => {
      const doc = change(state.doc);
      if (doc === state.doc) return state;
      const now = Date.now();
      const merge =
        coalesceKey !== undefined &&
        coalesceKey === state.lastKey &&
        now - state.lastTime < COALESCE_MS;
      return {
        doc,
        past: merge ? state.past : [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: coalesceKey,
        lastTime: now,
      };
    }),
  undo: () =>
    set((s) =>
      s.past.length
        ? {
            doc: s.past[s.past.length - 1],
            past: s.past.slice(0, -1),
            future: [s.doc, ...s.future],
            lastKey: undefined,
          }
        : s,
    ),
  redo: () =>
    set((s) =>
      s.future.length
        ? {
            doc: s.future[0],
            past: [...s.past, s.doc],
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
      past: [],
      future: [],
      lastKey: undefined,
    })),
  rename: (name) => set({ name }),
}));

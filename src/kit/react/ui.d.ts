/* Types of window.UI and window.ICONS (web/components.js, web/icons.js), as far as React apps use them. */

export interface Option<V> {
  value: V
  label: string
  title?: string
  group?: string
  hint?: string
}

export type MenuItem =
  | '-'
  | { header: string }
  | { label: string; icon?: string; kbd?: string; hint?: string; title?: string; danger?: boolean; disabled?: boolean; run(): void }
  /* A tick row: the menu stays open, and every tick is asked again after a click */
  | { label: string; kbd?: string; hint?: string; title?: string; disabled?: boolean; checked(): boolean; toggle(): void }

/* What the user picked in the style setting; saved as it is */
export interface StyleChoice {
  style: string
  parts: Record<string, string>
}

export type ThemeMode = 'system' | 'dark' | 'light' | 'oled'

interface Settable<V> {
  set(value: V): void
}

interface DialogBox extends HTMLElement {
  error(text: string): void
  close(value?: unknown): void
}

interface Kit {
  ACCENTS: { name: string; dark: string; light: string; label?: string }[]
  applyTheme(mode?: ThemeMode, accent?: string): void
  applyStyle(choice?: StyleChoice): void
  stylePicker(host: Element, choice: StyleChoice | undefined, onChange: (choice: StyleChoice) => void, options?: { skip?: string[] }): Settable<StyleChoice>
  scaling(saved?: number, onChange?: (percent: number) => void): Settable<number>
  SCALES: number[]
  rectOf(element: Element): { left: number; right: number; top: number; bottom: number; width: number; height: number }
  pointOf(event: { clientX: number; clientY: number }): { x: number; y: number }
  toast(text: string, colour?: string, click?: { title: string; run(): void } | null): void
  openDialog(dialog: {
    title: string
    html?: string
    actions: { label: string; value: unknown; kind?: 'primary' | 'danger' }[]
    onOpen?(box: DialogBox): void
    onAction?(value: unknown, box: DialogBox): unknown
  }): Promise<unknown>
  ask(title: string, text: string, okLabel: string): Promise<boolean>
  segmented<V>(host: Element, options: Option<V>[], value: V, onChange: (value: V) => void): Settable<V>
  dropdown<V>(button: HTMLButtonElement, options: { options: Option<V>[]; value: V; onChange(value: V): void }): Settable<V> & { close(): void }
  menu(anchor: Element | { x: number; y: number }, items: MenuItem[]): void
  section(details: HTMLDetailsElement): HTMLDetailsElement
  slider(range: HTMLInputElement, out: HTMLElement, onInput: (value: number) => void, format?: (value: number | string) => string): Settable<number>
  title(input: HTMLInputElement, value: string, onCommit: (value: string) => void): Settable<string>
}

declare global {
  interface Window {
    UI: Kit
    ICONS: Record<string, string>
  }
}

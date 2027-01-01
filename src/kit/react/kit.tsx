/* The kit for React apps: thin wrappers, so an app writes <Dropdown> and gets exactly what web/ draws.
   Nothing here has a look of its own; that stays in web/*.css, and behaviour in web/components.js.
   Copy web/ and react/ into the app side by side (src/kit/web, src/kit/react) and import from this file only.

   Icon        <Icon name="cog" />                         a line icon from icons.js
   IconButton  <IconButton icon label on onClick />        a square button; label is its tooltip and its name
   Segmented   <Segmented options value onChange label />  one of 2-4 options
   Dropdown    <Dropdown options value onChange label />   more than 4 options; never a <select>
   MenuButton  <MenuButton items icon label>text</...>     a button that opens a list of actions
   Slider      <Slider min max step value onChange label />  a slider with its value in a field beside it
   Field       <Field value onCommit label />              text that applies on Enter or when leaving it, Esc goes back
   NumberField <NumberField value min max onCommit label />  the same for a number without a natural range
   Title       <Title value onCommit label />              a name that is a heading until it is clicked; it shows value, so ignoring
                                                       an empty text in onCommit brings the old name back
   Section     <Section title tools>...</Section>          a group that opens and closes
   StylePicker <StylePicker value onChange skip />         the style setting, next to theme and accent
   Plain <button>, input.switch, .hint and the area classes need no wrapper. */

import '../web/tokens.css'
import '../web/components.css'
import '../web/styles.css'
import '../web/icons.js'
import '../web/components.js'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { MenuItem, Option, StyleChoice } from './ui'

export const UI = window.UI

export const Icon = ({ name }: { name: string }) => (
  <span className="ui-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: window.ICONS[name] ?? '' }} />
)

export function IconButton(props: {
  icon: string
  label: string
  on?: boolean
  disabled?: boolean
  kind?: 'primary' | 'danger'
  onClick(): void
}) {
  const { icon, label, on, disabled, kind, onClick } = props
  return (
    <button
      type="button"
      className={['icon', kind, on && 'on'].filter(Boolean).join(' ')}
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}>
      <Icon name={icon} />
    </button>
  )
}

interface Control<V> {
  set(value: V): void
  close?(): void
}

/* Puts a control that the kit builds itself into the page. It is built anew only when `shape` changes; a new value is
   passed on with set(), so an open list or a slider being dragged is not interrupted. */
function useBuilt<V>(value: V, shape: unknown, build: (host: HTMLElement) => Control<V>) {
  const host = useRef<HTMLSpanElement>(null)
  const control = useRef<Control<V>>(undefined)
  const shapeKey = JSON.stringify(shape)
  useLayoutEffect(() => {
    const element = host.current!
    control.current = build(element)
    return () => {
      control.current?.close?.() // an open list lies outside of the host
      element.replaceChildren()
    }
  }, [shapeKey])
  useLayoutEffect(() => control.current?.set(value), [value, shapeKey])
  return host
}

/* The newest version of a handler, for a control that was built with an older one. */
function useLatest<T>(value: T) {
  const latest = useRef(value)
  useLayoutEffect(() => {
    latest.current = value
  })
  return latest
}

function add<K extends keyof HTMLElementTagNameMap>(host: HTMLElement, tag: K, label: string) {
  const element = document.createElement(tag)
  element.setAttribute('aria-label', label)
  host.append(element)
  return element
}

interface ChoiceProps<V> {
  label: string
  options: Option<V>[]
  value: V
  onChange(value: NoInfer<V>): void
}

export function Segmented<V extends string | number>({ label, options, value, onChange }: ChoiceProps<V>) {
  const change = useLatest(onChange)
  const host = useBuilt(value, [label, options], (el) =>
    UI.segmented(add(el, 'div', label), options, value, (v) => change.current(v)),
  )
  return <span className="ui-host" ref={host} />
}

export function Dropdown<V extends string | number>({ label, options, value, onChange }: ChoiceProps<V>) {
  const change = useLatest(onChange)
  const host = useBuilt(value, [label, options], (el) =>
    UI.dropdown(add(el, 'button', label), { options, value, onChange: (v) => change.current(v) }),
  )
  return <span className="ui-host" ref={host} />
}

export function MenuButton(props: { label: string; icon?: string; disabled?: boolean; items: MenuItem[]; children?: ReactNode }) {
  const { label, icon, disabled, items, children } = props
  return (
    <button
      type="button"
      className={children ? undefined : 'icon'}
      title={label}
      aria-label={label}
      aria-haspopup="menu"
      disabled={disabled}
      onClick={(e) => UI.menu(e.currentTarget, items)}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  )
}

const toText = (digits: number) => (value: number | string) => String(+(+value).toFixed(digits))
const rounded = toText(2) // dragging is rough
const exact = toText(4) // a typed number is shown as it was typed

export function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange(value: number): void
}) {
  const { label, value, min, max, step = 1, onChange } = props
  const change = useLatest(onChange)
  const host = useBuilt(value, [label, min, max, step], (el) => {
    const range = add(el, 'input', `${label} slider`)
    Object.assign(range, { type: 'range', min, max, step, value })
    const field = add(el, 'input', label)
    field.className = 'ui-slider-val'
    field.inputMode = 'decimal'
    return UI.slider(range, field, (v) => change.current(v), rounded)
  })
  return <span className="ui-host" ref={host} />
}

export function Field(props: { label: string; value: string; maxLength?: number; autoFocus?: boolean; onCommit(value: string): void; onDone?(): void }) {
  const { label, value, maxLength, autoFocus, onCommit, onDone } = props
  const [draft, setDraft] = useState<string>()
  // Esc takes the focus away too, and leaving the field would otherwise apply what was just dropped
  const dropped = useRef(false)
  const leave = () => {
    if (!dropped.current && draft !== undefined && draft !== value) onCommit(draft)
    dropped.current = false
    setDraft(undefined)
    onDone?.()
  }
  return (
    <input
      aria-label={label}
      maxLength={maxLength}
      autoFocus={autoFocus}
      value={draft ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={leave}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return
        dropped.current = e.key === 'Escape'
        e.stopPropagation()
        e.currentTarget.blur()
      }}
    />
  )
}

export function NumberField(props: { label: string; value: number; min?: number; max?: number; onCommit(value: number): void }) {
  const { label, value, min = -Infinity, max = Infinity, onCommit } = props
  return (
    <Field
      label={label}
      value={exact(value)}
      onCommit={(text) => {
        const typed = Number(text.trim().replace(/[−–]/g, '-').replace(',', '.'))
        if (text.trim() && Number.isFinite(typed)) onCommit(Math.min(max, Math.max(min, typed)))
      }}
    />
  )
}

export function Title(props: { label: string; value: string; maxLength?: number; onCommit(value: string): void }) {
  const { label, value, maxLength, onCommit } = props
  const commit = useLatest(onCommit)
  const host = useBuilt(value, [label, maxLength], (el) => {
    const input = add(el, 'input', label)
    if (maxLength !== undefined) input.maxLength = maxLength
    return UI.title(input, value, (v) => commit.current(v))
  })
  return <span className="ui-host" ref={host} />
}

export function Section({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null)
  useEffect(() => void UI.section(details.current!), [])
  return (
    <details className="ui-sec" open ref={details}>
      <summary>
        {title} {tools}
      </summary>
      {children}
    </details>
  )
}

export function StylePicker(props: { value?: StyleChoice; onChange(value: StyleChoice): void; skip?: string[] }) {
  const { value, onChange, skip } = props
  const change = useLatest(onChange)
  const host = useBuilt(value, skip, (el) => {
    const box = document.createElement('div')
    el.append(box)
    const picker = UI.stylePicker(box, value, (v) => change.current(v), { skip })
    return { set: (v) => v && picker.set(v) }
  })
  return <span className="ui-host" ref={host} />
}

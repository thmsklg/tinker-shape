// Shared UI components: element lookup, theme, toast, dialog (and confirm), segmented control, dropdown, busy.
// Classic script, so it also works from a double-clicked file: <script src="components.js"></script>.
// Everything is on window.UI (in an ES module: const { toast, dropdown } = window.UI).
// The switch needs no script: <input type="checkbox" class="switch" role="switch">.
// A collapsible section: UI.section(details.ui-sec) once; buttons in its label do not toggle it.

;(() => {
  const $ = (id) => document.getElementById(id)

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  const CHECK =
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>'
  const CHEVRON =
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6L8 10.5 12.5 6"/></svg>'

  // Accent presets: dark-base and light-base values, each with its text colour for the tint (4.5:1)
  const ACCENTS = [
    { name: 'green', label: 'Green', dark: '#7ebc0a', light: '#5b8700', darkText: '#a6d85a', lightText: '#456800' },
    { name: 'blue', label: 'Blue', dark: '#4aa3e8', light: '#1f6fb8', darkText: '#7cc0f2', lightText: '#185c99' },
    { name: 'violet', label: 'Violet', dark: '#a78bfa', light: '#6d4fd8', darkText: '#c4b1fc', lightText: '#5a3cc0' },
    { name: 'amber', label: 'Amber', dark: '#f2b33d', light: '#a35f0b', darkText: '#f7c96e', lightText: '#87500a' },
    { name: 'rose', label: 'Rose', dark: '#f47a8e', light: '#c8284a', darkText: '#f8a1b0', lightText: '#a81f3d' },
    { name: 'teal', label: 'Teal', dark: '#3dbbae', light: '#1d7f75', darkText: '#6fd3c8', lightText: '#176a62' },
  ]

  /* Scale: the size of the whole app in percent. Ctrl + wheel anywhere, Ctrl + plus and Ctrl + minus change it, Ctrl + 0
     or a click on the "Size 120%" note goes back to 100%. A part with its own Ctrl + wheel (a picture, a grid of tiles) keeps it by calling preventDefault().
     scaling(saved, onChange?) -> { set(percent) }   call once at start. onChange(percent) runs when the user changed it:
     save it there and show it in the settings. set() is for the settings control and doesn't call onChange. */
  const SCALES = [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200]
  const NOTCH = 50 // a wheel sends more than this per notch; a touchpad sends many small turns that add up to it
  function scaling(saved, onChange) {
    let now = 100
    let rest = 0
    const set = (percent) => {
      const before = now
      now = Math.min(SCALES.at(-1), Math.max(SCALES[0], Math.round(+percent) || 100))
      const root = document.documentElement
      root.style.zoom = now / 100
      root.style.setProperty('--scale', now / 100)
      if (now !== before) dispatchEvent(new Event('resize')) // open popups and the app's own measuring follow
    }
    const change = (percent) => {
      const before = now
      set(percent)
      toast(`Size ${now}%`, '', now === 100 ? null : { title: 'Back to 100%', run: () => change(100) })
      if (now !== before) onChange?.(now)
    }
    const step = (dir) => change((dir > 0 ? SCALES.find((s) => s > now) : SCALES.findLast((s) => s < now)) ?? now)
    addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey || e.defaultPrevented) return
        e.preventDefault()
        if (Math.sign(e.deltaY) !== Math.sign(rest)) rest = 0
        rest += e.deltaY
        if (Math.abs(rest) < NOTCH) return
        rest = 0
        step(-e.deltaY)
      },
      { passive: false },
    )
    addEventListener('keydown', (e) => {
      if (!e.ctrlKey || e.altKey || e.defaultPrevented) return
      if (e.key === '0') change(100)
      else if (e.key === '+' || e.key === '=') step(1)
      else if (e.key === '-') step(-1)
      else return
      e.preventDefault()
    })
    set(saved ?? 100)
    return { set }
  }
  /* Measuring: the browser gives getBoundingClientRect(), clientX and innerWidth in screen px, which differ from the px of
     style.left and offsetWidth once the app is scaled. These give all of them in the px of style.left:
     rectOf(element) -> { left, right, top, bottom, width, height }   pointOf(mouse event) -> { x, y }
       A button counts at its full size, also while it is pressed and drawn smaller, so what opens at it is in place.
     windowSize() -> { width, height } */
  const scaleNow = () => document.documentElement.currentCSSZoom || 1
  const unscale = (o) => Object.fromEntries(['left', 'right', 'top', 'bottom', 'width', 'height'].map((k) => [k, (o[k] ?? 0) / scaleNow()]))
  const rectOf = (el) => {
    const r = unscale(el.getBoundingClientRect())
    if (!(el instanceof HTMLButtonElement) || getComputedStyle(el).scale === 'none') return r
    const x = (el.offsetWidth - r.width) / 2, y = (el.offsetHeight - r.height) / 2
    return { left: r.left - x, right: r.right + x, top: r.top - y, bottom: r.bottom + y, width: el.offsetWidth, height: el.offsetHeight }
  }
  const pointOf = (e) => ({ x: e.clientX / scaleNow(), y: e.clientY / scaleNow() })
  const windowSize = () => ({ width: innerWidth / scaleNow(), height: innerHeight / scaleNow() })

  /* Narrow windows: a class on <html> while the window is at most so many px wide, the app's size counted in (a media
     query doesn't see it). The kit's own are .ui-narrow and .ui-medium.
     widths({ class: px })   adds an app's own, e.g. widths({ tiny: 560 }) for .tiny in its css. */
  const WIDTHS = { 'ui-narrow': 600, 'ui-medium': 760 }
  const paintWidths = () => {
    for (const [name, width] of Object.entries(WIDTHS)) document.documentElement.classList.toggle(name, windowSize().width <= width)
  }
  function widths(more) {
    Object.assign(WIDTHS, more)
    paintWidths()
  }
  addEventListener('resize', paintWidths) // set() above sends one too; first in line, so the app's own handlers find the classes set
  paintWidths()

  /* Theme: mode 'system' | 'dark' | 'light' | 'oled' (black, never picked by 'system'), accent = a name from ACCENTS or any '#rrggbb' (custom colour;
     its light-base and text shades are derived).
     Call again whenever either changes; 'system' follows Windows live. */
  function applyTheme(mode = 'system', accent = 'green') {
    const root = document.documentElement
    if (mode === 'system') delete root.dataset.theme
    else root.dataset.theme = mode
    const a =
      ACCENTS.find((x) => x.name === accent) ||
      (/^#[0-9a-f]{6}$/i.test(accent)
        ? {
            dark: accent,
            light: `color-mix(in srgb, ${accent} 70%, #000)`,
            darkText: `color-mix(in srgb, ${accent} 75%, #fff)`,
            lightText: `color-mix(in srgb, ${accent} 55%, #000)`,
          }
        : ACCENTS[0])
    const mq = matchMedia('(prefers-color-scheme: light)')
    const paint = () => {
      const light = mode === 'light' || (mode === 'system' && mq.matches)
      root.style.setProperty('--accent', light ? a.light : a.dark)
      root.style.setProperty('--accent-text', light ? a.lightText : a.darkText)
    }
    paint()
    mq.onchange = paint
  }

  /* Style: how the parts look, apart from the colours (drawn by styles.css). A choice is { style, parts }: the name of a
     style and only what the user changed in it, e.g. { style: 'panels', parts: { fields: 'edge' } }. Save that as it is.
     The first option of a part is the Soft style. */
  const STYLE_PARTS = {
    window: { label: 'Window', options: { top: 'Sidebar on top', lines: 'Lines', panels: 'Panels' } },
    corners: { label: 'Corners', options: { soft: 'Soft', sharp: 'Sharp', round: 'Round' } },
    size: { label: 'Spacing', options: { normal: 'Normal', compact: 'Compact', roomy: 'Roomy' } },
    buttons: { label: 'Buttons', options: { edge: 'Soft edge', outline: 'Outline', flat: 'No edge' } },
    main: { label: 'Main button', options: { tint: 'Tinted', solid: 'Solid' } },
    chosen: { label: 'Chosen items', options: { grey: 'Grey', accent: 'Accent' } },
    fields: { label: 'Text fields', options: { edge: 'Thin edge', sunk: 'Sunk in', line: 'Underline' } },
    rows: { label: 'Table rows', options: { plain: 'No lines', lines: 'Lines', striped: 'Striped' } },
  }
  // The first one is the default in every app. parts: only what differs from Soft, which is what the css draws by itself.
  const STYLES = [
    { name: 'panels', label: 'Panels', hint: 'Every area is its own rounded panel.', parts: { window: 'panels', buttons: 'flat' } },
    { name: 'soft', label: 'Soft', hint: 'Soft edges, no lines, the sidebar on top.', parts: {} },
    { name: 'classic', label: 'Classic', hint: 'Thin lines between the areas and the rows, sharper corners.', parts: { window: 'lines', corners: 'sharp', rows: 'lines' } },
    { name: 'flat', label: 'Flat', hint: 'No edges at all, only fills, and striped tables.', parts: { buttons: 'flat', fields: 'sunk', rows: 'striped' } },
    { name: 'compact', label: 'Compact', hint: 'Smaller controls and less space, for windows full of things.', parts: { size: 'compact', window: 'lines', corners: 'sharp', rows: 'striped' } },
    { name: 'bold', label: 'Bold', hint: 'More of the accent colour, outlined buttons and more space.', parts: { size: 'roomy', buttons: 'outline', main: 'solid', chosen: 'accent' } },
  ]

  // Every part's option for a choice. Anything unknown (an old or broken setting) falls back to the default style.
  function styleParts(choice) {
    const style = STYLES.find((s) => s.name === choice?.style) || STYLES[0]
    const full = {}
    for (const [part, { options }] of Object.entries(STYLE_PARTS)) {
      const own = choice?.parts?.[part]
      full[part] = Object.hasOwn(options, own ?? '') ? own : style.parts[part] || Object.keys(options)[0]
    }
    return full
  }

  // Call at start and whenever the choice changes, next to applyTheme(). el: only for a sample inside a page.
  function applyStyle(choice, el = document.documentElement) {
    for (const [part, option] of Object.entries(styleParts(choice))) el.setAttribute('data-ui-' + part, option)
  }

  /* The style setting: a dropdown with the styles, and every part of it below. Applies at once; the app saves what
     onChange gets. skip: parts the app has nothing for, e.g. ['rows'] without tables. -> { set(choice) } */
  function stylePicker(el, choice, onChange, { skip = [] } = {}) {
    el.innerHTML = `<div class="form"><label>Style</label><button></button><span class="hint note"></span></div>
      <details class="ui-sec sub"><summary>Change parts of it</summary><div class="form"></div></details>`
    const [styleForm, partForm] = el.querySelectorAll('.form')
    const hint = styleForm.querySelector('.hint')
    section(el.querySelector('details'))
    let style, parts
    const read = (c) => {
      style = STYLES.find((s) => s.name === c?.style) || STYLES[0]
      parts = styleParts(c)
    }
    const base = () => styleParts({ style: style.name })
    const paint = () => {
      list.set(style.name)
      for (const part in pickers) pickers[part].set(parts[part])
      hint.textContent = style.hint
    }
    const changed = () => {
      const plain = base()
      const next = { style: style.name, parts: Object.fromEntries(Object.entries(parts).filter(([p, v]) => v !== plain[p])) }
      paint()
      applyStyle(next)
      onChange?.(next)
    }
    read(choice)
    const list = dropdown(styleForm.querySelector('button'), {
      options: STYLES.map((s) => ({ value: s.name, label: s.label })),
      value: style.name,
      onChange: (name) => {
        read({ style: name })
        changed()
      },
    })
    const pickers = {}
    for (const [part, { label, options }] of Object.entries(STYLE_PARTS)) {
      if (skip.includes(part)) continue
      partForm.insertAdjacentHTML('beforeend', `<label>${esc(label)}</label><div><div aria-label="${esc(label)}"></div></div>`)
      pickers[part] = segmented(
        partForm.lastElementChild.firstElementChild,
        Object.entries(options).map(([value, text]) => ({ value, label: text })),
        parts[part],
        (option) => {
          parts[part] = option
          changed()
        },
      )
    }
    paint()
    return {
      set(c) {
        read(c)
        paint()
      },
    }
  }

  // A short message at the top, in the past tense ("Moved 4 files"). Creates its own element.
  // click: { title, run } makes the note clickable while it shows; it then stays as long as the mouse is on it.
  function toast(text, color, click) {
    let el = $('toast')
    if (!el) {
      el = document.createElement('div')
      el.id = 'toast'
      el.setAttribute('role', 'status')
      document.body.appendChild(el)
    }
    el.textContent = text
    el.style.color = color || ''
    el.style.opacity = 1
    const clickable = (on) => {
      el.classList.toggle('click', on)
      el.title = on ? click.title : ''
      el.onclick = on ? click.run : null
    }
    const leave = () => {
      clearTimeout(toast.t)
      toast.t = setTimeout(() => {
        el.style.opacity = 0
        clickable(false)
      }, 1500)
    }
    clickable(!!click)
    el.onpointerenter = () => clearTimeout(toast.t)
    el.onpointerleave = leave
    leave()
  }

  /* Dialog. actions: [{label, value, kind: 'primary' | 'danger'}]
     The last action is the default (Enter), Esc and a click outside cancel (value null).
     onAction(value, box) may return false to keep the dialog open (a form with errors; box.error(text)).
     Resolves with the chosen value. */
  // An action with park: true ("Hide") puts the dialog away without ending it: its task goes on, and box.unpark()
  // brings it back as it was (ticks, open rows, scroll place). Esc and a click outside then hide it too, so nothing
  // long-running is lost by accident. onPark(box) is where the app shows the way back (a .ui-progress button).
  // box.close(value) ends a dialog from code, hidden or not.
  function openDialog({ title, html = '', actions, onOpen, onAction, onPark }) {
    return new Promise((resolve) => {
      const m = document.createElement('div')
      m.id = 'modal'
      const def = actions[actions.length - 1]
      const away = actions.find((a) => a.park) // what Esc and a click outside do, if the dialog can be hidden
      m.innerHTML = `<div role="dialog" aria-modal="true"><b>${esc(title)}</b>${html ? `<div class="ui-dialog-body">${html}</div>` : ''}<div class="err"></div><div class="actions">${actions
        .map(
          (a, i) =>
            `<button data-ui-i="${i}" class="${a.kind || ''}">${esc(a.label)}${
              a === def ? ' <kbd>Enter</kbd>' : (away ? a === away : a.value == null) ? ' <kbd>Esc</kbd>' : ''
            }</button>`,
        )
        .join('')}</div></div>`
      const box = m.firstElementChild
      box.error = (t) => (box.querySelector('.err').textContent = t)
      // While the dialog is open, Tab stays in it: everything behind it is inert (the toast is not, it has news).
      // Menus opened from the dialog come later, so they work.
      let behind = []
      const show = () => {
        behind = [...document.body.children].filter((el) => !el.inert && el.id !== 'toast')
        for (const el of behind) el.inert = true
        document.body.appendChild(m)
        addEventListener('keydown', key, true)
      }
      const hide = () => {
        for (const el of behind) el.inert = false
        behind = []
        m.remove()
        removeEventListener('keydown', key, true)
      }
      const finish = (value) => {
        hide()
        resolve(value)
      }
      const choose = async (value) => {
        if (value != null && onAction && (await onAction(value, box)) === false) return
        finish(value)
      }
      const press = (a) => (a.park ? box.park() : choose(a.value))
      const dismiss = () => (away ? box.park() : choose(null))
      const list = () => box.querySelector('.ui-dialog-scroll') || box.querySelector('.ui-dialog-body')
      let scrolled = 0
      box.close = (value = null) => finish(value)
      box.park = () => {
        if (!m.isConnected) return
        scrolled = list()?.scrollTop || 0
        hide()
        onPark?.(box)
      }
      // back as it was; false while another dialog is open
      box.unpark = () => {
        if (document.getElementById('modal')) return false
        show()
        if (list()) list().scrollTop = scrolled
        box.querySelector('.actions button:last-child').focus({ preventScroll: true })
        return true
      }
      const key = (e) => {
        // a dialog on top of this one, or a menu opened from it, takes the keys first
        if (m.inert || document.querySelector('.dd-pop:not([inert])')) return
        if (e.key === 'Escape') dismiss()
        // (a field with data-own-enter does its own thing on Enter, such as searching)
        else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && !e.target.closest?.('[data-own-enter]')) press(def)
        else return
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      // Outside means pressed and let go there: selecting text in a field may end outside, and that must not lose what was typed.
      let outside = false
      m.addEventListener('pointerdown', (e) => (outside = e.target === m))
      m.addEventListener('pointerup', (e) => (outside &&= e.target === m))
      m.addEventListener('click', (e) => {
        const b = e.target.closest('.actions button')
        if (b) press(actions[+b.dataset.uiI])
        else if (outside && e.target === m) dismiss()
      })
      show()
      ;(onOpen ? onOpen(box) : box.querySelector('.actions button:last-child').focus())
    })
  }

  /* Busy: the button's icon spins until the work is done, then finishes its turn, so it never stops mid-way.
     busy(button, promise or () => promise) -> the work's result. Clicks are ignored meanwhile. */
  function busy(btn, work) {
    btn.classList.add('spinning')
    btn.setAttribute('aria-busy', 'true')
    const svg = btn.querySelector('svg')
    const done = () =>
      new Promise((resolve) => {
        const stop = () => {
          btn.classList.remove('spinning')
          btn.removeAttribute('aria-busy')
          resolve()
        }
        if (svg && svg.getAnimations().length) svg.addEventListener('animationiteration', stop, { once: true })
        else stop()
      })
    return Promise.resolve()
      .then(() => (typeof work === 'function' ? work() : work))
      .finally(done)
  }

  // Confirm with a red default button; resolves true / false
  async function ask(title, text, okLabel) {
    const v = await openDialog({
      title,
      html: `<div class="hint">${esc(text)}</div>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: okLabel, value: true, kind: 'danger' },
      ],
    })
    return v === true
  }

  /* Segmented control: one of 2-4 options, all visible.
     segmented(el, [{value, label, title?}], value, onChange) -> { set(value) } */
  function segmented(el, options, value, onChange) {
    el.classList.add('seg')
    el.setAttribute('role', 'radiogroup')
    el.innerHTML = options
      .map(
        (o) =>
          `<button type="button" role="radio" data-v="${esc(o.value)}" title="${esc(o.title || '')}">${esc(o.label)}</button>`,
      )
      .join('')
    const paint = (v) => {
      for (const b of el.children) {
        const on = b.dataset.v === String(v)
        b.classList.toggle('on', on)
        b.setAttribute('aria-checked', String(on))
      }
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button')
      if (!b || b.classList.contains('on')) return
      const opt = options.find((o) => String(o.value) === b.dataset.v)
      paint(opt.value)
      onChange(opt.value)
    })
    paint(value)
    return { set: paint }
  }

  /* Dropdown: more than four options. Replaces <select>, whose list Windows draws in its own colours.
     dropdown(button, { options: [{value, label, group?, swatch?, hint?}], value, onChange, search?, placeholder?, showHint? })
       -> { set(value), open(), close() }; close() before the button is taken away, its list lies outside of it
     Options with the same group are listed under that label. search: true adds a filter field (on by default
     above 10 options); it matches the label and the grey hint. showHint: true also shows the chosen option's hint
     in the button (e.g. a song's artist next to its title). Keys: arrows, Home / End, Enter, Esc; typing jumps (or filters with search). */
  function dropdown(btn, { options, value, onChange, search, placeholder = 'Choose…', showHint = false }) {
    btn.classList.add('dd')
    btn.type = 'button'
    btn.setAttribute('aria-haspopup', 'listbox')
    btn.setAttribute('aria-expanded', 'false')
    const useSearch = search ?? options.length > 10
    let current = value
    let pop = null

    const label = (o) =>
      (o.swatch ? `<span class="dd-swatch" style="background:${esc(o.swatch)}"></span>` : '') +
      `<span class="dd-text">${esc(o.label)}</span>`
    const paintButton = () => {
      const o = options.find((x) => String(x.value) === String(current))
      btn.innerHTML = (o ? label(o) + (showHint && o.hint ? `<span class="dd-hint">${esc(o.hint)}</span>` : '') : `<span class="dd-text dd-placeholder">${esc(placeholder)}</span>`) + CHEVRON
    }

    const close = (refocus = true) => {
      if (!pop) return
      pop.remove()
      pop = null
      btn.setAttribute('aria-expanded', 'false')
      removeEventListener('pointerdown', outside, true)
      removeEventListener('keydown', key, true)
      removeEventListener('resize', reposition)
      removeEventListener('scroll', reposition, true)
      if (refocus) btn.focus()
    }
    const outside = (e) => {
      if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(false)
    }
    const reposition = () => {
      if (!pop) return
      const r = rectOf(btn)
      pop.style.minWidth = r.width + 'px'
      // never taller than the room on its side, a big scale leaves little (then it scrolls)
      const below = windowSize().height - r.bottom - 12
      const above = r.top - 12
      pop.style.maxHeight = ''
      const wanted = pop.offsetHeight
      const up = below < wanted && above > below
      const h = Math.min(wanted, Math.max(120, up ? above : below))
      pop.style.maxHeight = h + 'px'
      pop.style.left = Math.min(r.left, windowSize().width - pop.offsetWidth - 8) + 'px'
      pop.style.top = (up ? r.top - h - 4 : r.bottom + 4) + 'px'
    }

    const items = () => [...pop.querySelectorAll('.dd-item')]
    const highlight = (el) => {
      for (const x of items()) x.classList.toggle('hl', x === el)
      el?.scrollIntoView({ block: 'nearest' })
    }
    const render = (filter = '') => {
      const f = filter.trim().toLowerCase()
      const found = options.filter((o) => !f || o.label.toLowerCase().includes(f) || (o.hint || '').toLowerCase().includes(f))
      // a list with a search field draws only the first matches: thousands of rows redrawn at every letter make
      // typing stutter, and nobody scrolls that far. The picked one is always among them
      const MOST = 100
      const shown = useSearch ? found.slice(0, MOST) : found
      const picked = found.find((o) => String(o.value) === String(current))
      if (picked && !shown.includes(picked)) shown.push(picked)
      const more = found.length - shown.length
      let html = ''
      let group
      for (const o of shown) {
        if (o.group && o.group !== group) html += `<div class="dd-group">${esc(o.group)}</div>`
        group = o.group
        const on = String(o.value) === String(current)
        html += `<div class="dd-item${on ? ' on' : ''}" role="option" aria-selected="${on}" data-v="${esc(o.value)}">
          <span class="dd-tick">${on ? CHECK : ''}</span>${label(o)}${o.hint ? `<span class="dd-hint">${esc(o.hint)}</span>` : ''}</div>`
      }
      if (more) html += `<div class="dd-empty">${more} more: type to narrow the list</div>`
      pop.querySelector('.dd-list').innerHTML = html || '<div class="dd-empty">Nothing found</div>'
      highlight(pop.querySelector('.dd-item.on') || pop.querySelector('.dd-item'))
    }
    const choose = (el) => {
      const o = options.find((x) => String(x.value) === el.dataset.v)
      close()
      if (String(o.value) === String(current)) return
      current = o.value
      paintButton()
      onChange(o.value)
    }
    let typed = ''
    const key = (e) => {
      const list = items()
      const i = list.findIndex((x) => x.classList.contains('hl'))
      if (e.key === 'Escape') close()
      else if (e.key === 'Tab') close(false)
      else if (e.key === 'ArrowDown') highlight(list[Math.min(i + 1, list.length - 1)])
      else if (e.key === 'ArrowUp') highlight(list[Math.max(i - 1, 0)])
      else if (e.key === 'Home' && !useSearch) highlight(list[0])
      else if (e.key === 'End' && !useSearch) highlight(list[list.length - 1])
      else if (e.key === 'Enter' && list[i]) choose(list[i])
      else if (!useSearch && e.key.length === 1) {
        clearTimeout(key.t)
        typed += e.key.toLowerCase()
        key.t = setTimeout(() => (typed = ''), 700)
        highlight(list.find((x) => x.textContent.trim().toLowerCase().startsWith(typed)) || list[i])
      } else return
      if (e.key !== 'Tab') e.preventDefault()
      e.stopPropagation()
    }

    const open = () => {
      if (pop) return close()
      pop = document.createElement('div')
      pop.className = 'dd-pop'
      pop.setAttribute('role', 'listbox')
      pop.innerHTML =
        (useSearch ? '<div class="dd-search"><input type="text" placeholder="Search" aria-label="Search"></div>' : '') +
        '<div class="dd-list"></div>'
      document.body.appendChild(pop)
      render()
      reposition()
      btn.setAttribute('aria-expanded', 'true')
      pop.addEventListener('pointermove', (e) => {
        const it = e.target.closest('.dd-item')
        if (it && !it.classList.contains('hl')) highlight(it)
      })
      pop.addEventListener('click', (e) => {
        const it = e.target.closest('.dd-item')
        if (it) choose(it)
      })
      const field = pop.querySelector('.dd-search input')
      if (field) {
        field.addEventListener('input', () => render(field.value))
        field.focus()
      } else {
        pop.tabIndex = -1
        pop.focus()
      }
      addEventListener('pointerdown', outside, true)
      addEventListener('keydown', key, true)
      addEventListener('resize', reposition)
      addEventListener('scroll', reposition, true)
    }

    btn.addEventListener('click', open)
    btn.addEventListener('keydown', (e) => {
      if (!pop && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        open()
      }
    })
    paintButton()
    return {
      set: (v) => {
        current = v
        paintButton()
      },
      open,
      close: () => close(false),
    }
  }

  /* Menu: a list of actions under a button (the ⋯ button, a right-click). Same look and keys as the dropdown.
     menu(anchor, [{label, icon?, kbd?, danger?, disabled?, run} | '-' | {header}])   opens it at once.
     title?: what a row means, shown on hover.
     A tick row {label, hint?, checked: () => bool, toggle()} switches on a click and the menu stays open (every tick
     row is then asked again, so an "All" row can follow the others). A long menu scrolls inside itself.
     anchor is a button (btn.onclick = () => menu(btn, items)) or a point {x, y} for a right-click menu. */
  function menu(anchor, items) {
    if (menu.close) return menu.close()
    const pop = document.createElement('div')
    pop.className = 'dd-pop'
    pop.setAttribute('role', 'menu')
    pop.tabIndex = -1
    pop.innerHTML = items
      .map((it, i) => {
        if (it === '-') return '<div class="dd-sep"></div>'
        if (it.header) return `<div class="dd-group">${esc(it.header)}</div>`
        const on = it.checked?.()
        const icon = on ? CHECK : it.icon && window.ICONS ? ICONS[it.icon] || '' : ''
        const role = it.checked ? `menuitemcheckbox" aria-checked="${!!on}` : 'menuitem'
        return `<div class="dd-item${it.danger ? ' danger' : ''}${it.disabled ? ' off' : ''}" role="${role}" data-ui-i="${i}"${it.title ? ` title="${esc(it.title)}"` : ''}>
          <span class="dd-tick">${icon}</span><span class="dd-text">${esc(it.label)}</span>${it.hint != null ? `<span class="dd-hint">${esc(it.hint)}</span>` : ''}${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}</div>`
      })
      .join('')
    document.body.appendChild(pop)
    const el = anchor instanceof Element ? anchor : null
    const r = el ? rectOf(el) : unscale({ left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y })
    // under the anchor, or above it if only that side has the room; never taller than the room (then it scrolls)
    const below = windowSize().height - r.bottom - 12,
      above = r.top - 12
    const up = below < pop.scrollHeight + 2 && above > below
    pop.style.maxHeight = Math.max(120, up ? above : below) + 'px'
    pop.style.left = Math.max(8, Math.min(r.left, windowSize().width - pop.offsetWidth - 8)) + 'px'
    pop.style.top = Math.max(8, up ? r.top - pop.offsetHeight - 4 : r.bottom + 4) + 'px'
    el?.setAttribute('aria-expanded', 'true')

    const rows = [...pop.querySelectorAll('.dd-item:not(.off)')]
    const highlight = (el) => rows.forEach((x) => x.classList.toggle('hl', x === el))
    const close = (refocus = true) => {
      pop.remove()
      menu.close = null
      el?.setAttribute('aria-expanded', 'false')
      removeEventListener('pointerdown', outside, true)
      removeEventListener('keydown', key, true)
      removeEventListener('scroll', closeQuiet, true)
      if (refocus) el?.focus()
    }
    // scrolling the page closes it; scrolling inside the menu does not. A tick menu stays while the list its ticks
    // filter jumps: only a scroll that moves its button closes it
    const ticks = items.some((it) => it.checked)
    const closeQuiet = (e) => {
      if (pop.contains(e.target)) return
      if (ticks && el && !e.target.contains?.(el)) return
      close(false)
    }
    const run = (el) => {
      const item = items[+el.dataset.uiI]
      if (item.checked) {
        item.toggle()
        for (const row of pop.querySelectorAll('[role=menuitemcheckbox]')) {
          const on = !!items[+row.dataset.uiI].checked()
          row.setAttribute('aria-checked', String(on))
          row.querySelector('.dd-tick').innerHTML = on ? CHECK : ''
        }
        return
      }
      close()
      item.run?.()
    }
    const outside = (e) => {
      if (!pop.contains(e.target) && !el?.contains(e.target)) close(false)
    }
    const key = (e) => {
      const i = rows.findIndex((x) => x.classList.contains('hl'))
      if (e.key === 'Escape') close()
      else if (e.key === 'Tab') return close(false)
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const next = rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]
        highlight(next)
        next?.scrollIntoView({ block: 'nearest' })
      } else if ((e.key === 'Enter' || e.key === ' ') && rows[i]) run(rows[i])
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    pop.addEventListener('pointermove', (e) => {
      const it = e.target.closest('.dd-item:not(.off)')
      if (it) highlight(it)
    })
    pop.addEventListener('click', (e) => {
      const it = e.target.closest('.dd-item:not(.off)')
      if (it) run(it)
    })
    menu.close = close
    pop.focus()
    addEventListener('pointerdown', outside, true)
    addEventListener('keydown', key, true)
    addEventListener('scroll', closeQuiet, true)
  }

  /* Popover: a panel of the app's own content under a button, like the dropdown's popup (e.g. the running tasks).
     popover(button, element, { onClose? }) -> close(). A click on the button again, a click outside or Esc closes it.
     The content may change while it is open; it never gets taller than the room below the button (then it scrolls). */
  function popover(btn, content, { onClose } = {}) {
    const pop = document.createElement('div')
    pop.className = 'dd-pop ui-popover'
    pop.setAttribute('role', 'dialog')
    pop.setAttribute('aria-label', btn.title || btn.textContent.trim())
    pop.tabIndex = -1
    pop.appendChild(content)
    document.body.appendChild(pop)
    const place = () => {
      const r = rectOf(btn)
      pop.style.maxHeight = Math.max(120, windowSize().height - r.bottom - 12) + 'px'
      pop.style.left = Math.max(8, Math.min(r.left, windowSize().width - pop.offsetWidth - 8)) + 'px'
      pop.style.top = r.bottom + 4 + 'px'
    }
    let open = true
    const close = (refocus = false) => {
      if (!open) return
      open = false
      pop.remove()
      btn.setAttribute('aria-expanded', 'false')
      removeEventListener('pointerdown', outside, true)
      removeEventListener('keydown', key, true)
      removeEventListener('resize', place)
      if (refocus) btn.focus()
      onClose?.()
    }
    const outside = (e) => {
      if (!pop.contains(e.target) && !btn.contains(e.target)) close()
    }
    const key = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      close(true)
    }
    place()
    btn.setAttribute('aria-expanded', 'true')
    pop.focus()
    addEventListener('pointerdown', outside, true)
    addEventListener('keydown', key, true)
    addEventListener('resize', place)
    return close
  }

  /* Sidebar: the app's main sections as icons in 32 px squares; expanded, the names show next to them.
     sidebar(nav, { items: [{value, label, icon}], footer?: [same], value, onChange, expanded?, onToggle?,
                    labels?: {expand, collapse} }) -> { set(value), expand(bool) }
     labels translate the toggle's name (default English).
     Footer items sit at the bottom (Settings). The toggle's arrow points where a click takes the sidebar. */
  function sidebar(nav, { items, footer = [], value, onChange, expanded = false, onToggle, labels = {} }) {
    const { expand: expandLabel = 'Expand', collapse: collapseLabel = 'Collapse' } = labels
    nav.classList.add('ui-sidebar')
    const icon = (n) => (window.ICONS ? ICONS[n] || '' : '')
    const row = (it) =>
      `<button type="button" class="side-item" data-v="${esc(it.value)}" title="${esc(it.label)}" aria-label="${esc(it.label)}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`
    nav.innerHTML =
      `<button type="button" class="side-item side-toggle"></button>` +
      items.map(row).join('') +
      '<div class="spacer"></div>' +
      footer.map(row).join('')
    const toggle = nav.querySelector('.side-toggle')
    const expand = (on) => {
      expanded = on
      nav.classList.toggle('open', on)
      const label = on ? collapseLabel : expandLabel
      toggle.innerHTML = icon(on ? 'back' : 'right') + `<span>${label}</span>`
      toggle.title = label
      toggle.setAttribute('aria-label', label)
      toggle.setAttribute('aria-expanded', String(on))
    }
    const paint = (v) => {
      for (const b of nav.querySelectorAll('.side-item[data-v]')) {
        const on = b.dataset.v === String(v)
        b.classList.toggle('on', on)
        if (on) b.setAttribute('aria-current', 'page')
        else b.removeAttribute('aria-current')
      }
    }
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('.side-item')
      if (!b) return
      if (b === toggle) {
        expand(!expanded)
        onToggle?.(expanded)
      } else if (!b.classList.contains('on')) {
        paint(b.dataset.v)
        onChange(b.dataset.v)
      }
    })
    expand(expanded)
    paint(value)
    return { set: paint, expand }
  }

  /* Collapsible section: call once per <details class="ui-sec">. Buttons in the label row act without toggling it,
     and a double click on the label does not select its text. The open state is the app's to remember. */
  function section(det) {
    const sum = det.querySelector(':scope > summary')
    sum.addEventListener('click', (e) => {
      if (e.target.closest('button')) e.preventDefault()
    })
    sum.addEventListener('mousedown', (e) => {
      if (e.detail > 1) e.preventDefault()
    })
    return det
  }

  /* Jump page: nav.ui-jump holds buttons with data-to="<section id>", body (.ui-jump-body) the sections. A click
     scrolls to the section; scrolling lights the entry of the section in view. jump(nav, body) -> { set(id) } */
  function jump(nav, body) {
    const buttons = [...nav.querySelectorAll('button[data-to]')]
    const sections = buttons.map((b) => body.querySelector('#' + b.dataset.to))
    const mark = (id) => buttons.forEach((b) => b.classList.toggle('on', b.dataset.to === id))
    const spy = () => {
      let now = sections[0]
      for (const s of sections) if (s.offsetTop <= body.scrollTop + 12) now = s
      mark(now.id)
    }
    // room under the last section, so that every section (also the short ones at the end) can be scrolled to the top
    const room = () => {
      const last = sections[sections.length - 1]
      body.style.paddingBottom = Math.max(0, body.clientHeight - last.offsetHeight) + 'px'
    }
    buttons.forEach((b, i) =>
      b.addEventListener('click', () => {
        body.scrollTo({ top: sections[i].offsetTop, behavior: 'smooth' })
        mark(b.dataset.to)
      }),
    )
    body.addEventListener('scroll', spy, { passive: true })
    addEventListener('resize', room)
    room()
    spy()
    return { set: (id) => body.scrollTo({ top: body.querySelector('#' + id).offsetTop }) }
  }

  /* Slider: an <input type="range"> drawn in the accent. Its filled part follows the value.
     slider(input, out?, onInput?, format?, opts?) -> { set(value) }
     out: an <output> that shows format(value), or an <input class="ui-slider-val"> that shows it and takes a typed
     value (Enter or leaving the field applies it, Esc goes back; "-12", "−12 dB", "3,5" all work; clamped to the
     range). The mouse wheel over the slider or its field moves it a step a notch (data-wheel="n": n per notch).
     opts: { wheel: false } leaves the wheel to the app; { parse(text) -> number } reads a typed value. */
  function slider(input, out, onInput, format = (v) => v, opts = {}) {
    const field = out?.tagName === 'INPUT'
    const paint = () => {
      const pct = ((input.value - input.min) / (input.max - input.min)) * 100
      input.style.setProperty('--fill', pct + '%')
      if (!out) return
      if (field) {
        if (document.activeElement !== out) out.value = format(input.value)
      } else out.textContent = format(input.value)
    }
    const apply = (v) => {
      const min = +input.min,
        max = +input.max,
        step = +input.step || 1
      v = Math.min(max, Math.max(min, Math.round((v - min) / step) * step + min))
      input.value = +v.toFixed(6)
      paint()
      onInput?.(+input.value)
    }
    input.addEventListener('input', () => {
      paint()
      onInput?.(+input.value)
    })
    if (opts.wheel !== false)
      for (const el of field ? [input, out] : [input])
        el.addEventListener(
          'wheel',
          (e) => {
            const d = e.deltaY || e.deltaX
            if (!d || input.disabled || e.ctrlKey) return // Ctrl + wheel is the app's scale
            e.preventDefault()
            const by = (+input.dataset.wheel || +input.step || 1) * (d < 0 ? 1 : -1)
            apply(+input.value + by)
          },
          { passive: false },
        )
    if (field) {
      const parse = opts.parse || ((t) => parseFloat(String(t).replace(/[−–]/g, '-').replace(',', '.')))
      out.addEventListener('change', () => {
        const v = parse(out.value)
        out.blur()
        if (Number.isNaN(v)) return paint() // not a number: the value stays as it was
        apply(v)
      })
      out.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') out.blur()
        else if (e.key === 'Escape') {
          out.value = format(input.value)
          out.blur()
        } else return
        e.preventDefault()
        e.stopPropagation()
      })
      out.addEventListener('blur', paint)
      out.addEventListener('focus', () => out.select())
    }
    paint()
    return {
      set: (v) => {
        input.value = v
        paint()
      },
    }
  }

  /* Title: a name that reads as a heading until it is clicked, then it is edited in place (rename a design, a project).
     title(input, value, onCommit) -> { set(value) }
     Enter or leaving it calls onCommit(text) when the text is new, Esc goes back. It then shows the value last set, so the
     app accepts a name with set(), and one it doesn't want (an empty one) is gone by itself. */
  function title(input, value, onCommit) {
    let current = value
    let editing = false
    let dropped = false
    let clicked = false
    let away = false // the window lost the focus, not the title
    const show = () => (input.value = current)
    input.classList.add('ui-title')
    input.type = 'text'
    input.spellcheck = false
    input.addEventListener('pointerdown', () => {
      clicked = !editing
      input.classList.remove('ui-keys')
    })
    // a browser shows its focus ring on every field, also a clicked one: here it is for the keyboard only
    input.addEventListener('focus', () => {
      if (!away) input.classList.toggle('ui-keys', !clicked)
      editing = true
      clicked = dropped = away = false
    })
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return
      dropped = e.key === 'Escape'
      e.preventDefault()
      e.stopPropagation()
      input.blur()
    })
    input.addEventListener('blur', () => {
      editing = false
      away = document.activeElement === input
      const text = input.value.trim()
      if (!dropped && text !== current) onCommit(text)
      show()
      input.scrollLeft = 0
    })
    show()
    return {
      set: (v) => {
        current = v
        if (!editing) show()
      },
    }
  }

  window.UI = { $, esc, ACCENTS, STYLES, STYLE_PARTS, SCALES, scaling, widths, rectOf, pointOf, windowSize, applyTheme, applyStyle, styleParts, stylePicker, toast, openDialog, ask, segmented, dropdown, busy, menu, popover, sidebar, section, jump, slider, title }
})()

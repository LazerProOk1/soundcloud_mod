// The list of a native <select>, drawn by the kit. The select stays: its value, label, form and events work as usual,
// only its list is ours. The marker glides on Animate UI's Highlight spring. See CATALOG.md.
import { mountHighlight } from './highlight.js'
import { easeHeight } from './live.js'
import { mountPopover, wholeField } from './presets.js'
import { words } from './words.js'

let serial = 0
const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** From here on a list has a search of its own accord. */
const MANY = 9

/**
 * Every select of an .ice-field, unless it is marked data-ice-native. data-ice-search always gives a search, its text is the hint.
 * A finger gets the list of the phone, which is made for it, except where a search was asked for.
 * @param {HTMLSelectElement} select
 */
export function mountSelect(select) {
  // A list that is always open has nothing to replace.
  if (select.multiple || select.size > 1) return {destroy() {}}
  const doc = select.ownerDocument, events = new AbortController(), {signal} = events, asked = select.hasAttribute('data-ice-search')
  const box = /** @type {HTMLElement} */ (select.closest('.ice-field') ?? select)
  let finger = false, last = 0, typed = ''
  const ours = () => !select.matches(':disabled') && (asked || !finger)
  /** @type {ReturnType<typeof build>|null} */
  let part = null
  /** A page may have hundreds of short selects: the list is made when one of them is first touched. */
  const wake = () => part ??= build()

  const press = () => {
    if (!ours()) return false
    select.focus({preventScroll:true})
    wake().popover.toggle()
  }
  const area = wholeField(select, box, select.labels ?? [], press, signal)
  for (const el of area) el.addEventListener('pointerdown', event => { finger = event.pointerType === 'touch' }, {signal, capture:true, passive:true})
  // The browser's own list stays shut: a mouse opens it on press, a finger after the touch, keys at once, a click made by a program in Chrome.
  select.addEventListener('mousedown', event => { if (ours()) { event.preventDefault(); select.focus() } }, {signal})
  select.addEventListener('touchend', event => { if (ours() && event.cancelable) { event.preventDefault(); wake().popover.toggle() } }, {signal})
  select.addEventListener('click', event => { if (ours()) { event.preventDefault(); wake().popover.toggle() } }, {signal})
  select.addEventListener('keydown', event => {
    const letter = event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey
    if (!letter && !['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const {popover, letter:start} = wake()
    popover.open()
    if (letter) queueMicrotask(() => start(event.key))
  }, {signal})
  if (asked) wake()

  function build() {
    const id = 'ice-select-' + ++serial, hint = select.dataset.iceSearch || words(select).find
    // The list lines up with the whole field, not with the text in it.
    box.setAttribute('data-ice-anchor', '')
    const panel = doc.createElement('div')
    panel.className = 'ice-select ice-layer'
    panel.innerHTML = `<div class="ice-ask"><svg class="ice-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
      <input role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${id}" autocomplete="off" spellcheck="false"></div><div class="ice-found" id="${id}" role="listbox" tabindex="-1"></div>`
    const field = panel.querySelector('input'), ask = /** @type {HTMLElement} */ (field.parentElement), list = /** @type {HTMLElement} */ (panel.querySelector('.ice-found'))
    field.placeholder = hint
    for (const el of [field, list, panel]) el.setAttribute('aria-label', select.getAttribute('aria-label') || select.labels?.[0]?.querySelector('span')?.textContent || hint)
    box.after(panel)

    let found = [], at = 0, search = asked, quiet = false
    const options = () => /** @type {HTMLElement[]} */ ([...list.querySelectorAll('[role=option]')])
    /** What holds the focus while the list is open. */
    const holder = () => search && (!quiet || doc.activeElement === field) ? field : list
    function aim(index, scroll = false) {
      at = index
      options().forEach((el, i) => el.toggleAttribute('data-aim', i === at))
      const el = options()[at]
      el ? holder().setAttribute('aria-activedescendant', el.id) : holder().removeAttribute('aria-activedescendant')
      if (scroll) el?.scrollIntoView({block:'nearest'})
      marker.sync()
    }
    function fill() {
      const want = plain(field.value.trim())
      found = [...select.options].filter(option => !option.hidden && (option.value || !want) && plain(option.text).includes(want))
      list.replaceChildren(...list.querySelectorAll(':scope > .ice-highlight'))
      let group = null
      found.forEach((option, i) => {
        const parent = option.parentElement === select ? null : /** @type {HTMLOptGroupElement} */ (option.parentElement)
        if (parent && parent !== group) list.append(Object.assign(doc.createElement('h3'), {textContent:parent.label}))
        group = parent
        const el = doc.createElement('div')
        el.id = `${id}-${i}`
        el.setAttribute('role', 'option')
        el.setAttribute('aria-selected', String(option.selected))
        if (option.disabled || parent?.disabled) el.setAttribute('aria-disabled', 'true')
        if (option.dataset.image !== undefined) el.append(face(option))
        el.append(Object.assign(doc.createElement('span'), {textContent:option.text}))
        if (option.dataset.note) el.append(Object.assign(doc.createElement('small'), {textContent:option.dataset.note}))
        list.append(el)
      })
      if (!found.length) list.append(Object.assign(doc.createElement('div'), {className:'ice-empty', textContent:words(select).nothing}))
      list.scrollTop = 0
      aim(want ? 0 : Math.max(0, found.findIndex(option => option.selected)), !want)
    }
    /** The picture of a line, or its letters while there is none: names stay in one column. @param {HTMLOptionElement} option */
    function face(option) {
      const letters = Object.assign(doc.createElement('span'), {className:'ice-avatar', textContent:option.text.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toUpperCase()})
      letters.setAttribute('aria-hidden', 'true')
      if (!option.dataset.image) return letters
      const image = Object.assign(doc.createElement('img'), {className:'ice-avatar', alt:'', loading:'lazy', decoding:'async', src:option.dataset.image})
      image.addEventListener('error', () => image.replaceWith(letters), {once:true})
      return image
    }
    const marker = mountHighlight(list, {mode:'value', items:'[role=option]', selected:'[data-aim]', spring:{stiffness:350, damping:35}})
    const popover = mountPopover(select, panel, {area, press:false, onOpen() {
      search = asked || select.options.length >= MANY
      ask.hidden = !search
      search ? panel.setAttribute('role', 'dialog') : panel.removeAttribute('role')
      // A search keeps its width while the list under it changes; a short list is as wide as its longest line.
      panel.style.width = search ? Math.max(200, box.offsetWidth) + 'px' : 'max-content'
      panel.style.minWidth = search ? '' : box.offsetWidth + 'px'
      field.value = typed = ''
      fill()
      // The panel has to be in place before it may take the focus, or the page would scroll to where it was.
      queueMicrotask(() => {
        // The keyboard of a phone would cover half of the lines before anyone has looked at them: a press on the search calls it.
        quiet = finger && panel.dataset.side === 'drawer'
        holder().focus({preventScroll:true})
        aim(at, true)
      })
    }})
    function choose(index) {
      const option = found[index]
      if (!option || option.disabled || option.parentElement?.matches('optgroup:disabled')) return
      popover.close({focus:true})
      if (option.selected) return
      option.selected = true
      for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, {bubbles:true}))
    }
    /** A letter starts the search. Without one it goes to the next line that begins with what was typed, like in the list of the system. */
    function letter(key) {
      if (search) { field.value = key; return fill() }
      const now = performance.now()
      typed = now - last > 700 ? key : typed + key
      last = now
      const same = [...typed].every(char => char === typed[0]), want = plain(same ? typed[0] : typed), from = same ? at + 1 : at
      for (let i = 0; i < found.length; i++) {
        const index = (from + i) % found.length
        if (plain(found[index].text).startsWith(want)) return aim(index, true)
      }
    }
    field.addEventListener('input', () => easeHeight(list, fill), {signal})
    panel.addEventListener('keydown', event => {
      if (event.isComposing) return
      const step = {ArrowDown:1, ArrowUp:-1}[event.key], edge = search ? undefined : {Home:0, End:found.length - 1}[event.key]
      if (step && found.length) { event.preventDefault(); aim((at + step + found.length) % found.length, true) }
      else if (edge !== undefined) { event.preventDefault(); aim(edge, true) }
      else if (event.key === 'Enter') { event.preventDefault(); choose(at) }
      else if (event.key === 'Tab') popover.close({focus:true})
      // The letter itself lands in the field, which has the focus by then.
      else if (search && doc.activeElement !== field && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) field.focus()
      else if (!search && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        // A space inside a typed name is a part of it.
        event.key === ' ' && !(typed && performance.now() - last < 700) ? choose(at) : letter(event.key)
      }
    }, {signal})
    const index = event => options().indexOf(event.target.closest('[role=option]'))
    list.addEventListener('pointermove', event => { const i = index(event); if (i >= 0 && i !== at) aim(i) }, {signal})
    list.addEventListener('click', event => { const i = index(event); if (i >= 0) choose(i) }, {signal})
    return {popover, letter, destroy() {
      marker.destroy()
      popover.destroy()
      panel.remove()
      box.removeAttribute('data-ice-anchor')
    }}
  }
  return {destroy() { events.abort(); part?.destroy() }}
}

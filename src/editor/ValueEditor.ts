/** Room the form needs around its middle, so all of it stays inside the viewport. */
const MARGIN_PX = 75;
const HEIGHT_PX = 50;

/** A small form that opens over a number in the scene. Enter or clicking away applies, Esc cancels. */
export class ValueEditor {
  private form?: HTMLFormElement;
  private apply?: () => void;

  constructor(private host: HTMLElement) {}

  get isOpen(): boolean {
    return !!this.form;
  }

  open(at: { x: number; y: number }, name: string, value: number, onCommit: (value: number) => void): void {
    this.commit();
    const form = document.createElement('form');
    form.className = 'ts-value';
    form.style.left = `${Math.min(Math.max(at.x, MARGIN_PX), this.host.clientWidth - MARGIN_PX)}px`;
    form.style.top = `${Math.min(Math.max(at.y, HEIGHT_PX / 2), this.host.clientHeight - HEIGHT_PX / 2)}px`;
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.inputMode = 'decimal';
    input.value = input.defaultValue = String(Math.round(value * 100) / 100);
    input.setAttribute('aria-label', name);
    label.append(name, input);
    form.append(label);

    this.form = form;
    this.apply = () => {
      const typed = Number(input.value.trim().replace(',', '.'));
      if (input.value.trim() && input.value !== input.defaultValue && Number.isFinite(typed)) {
        onCommit(typed);
      }
    };
    form.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.commit();
      } else if (event.key === 'Escape') {
        this.close();
      }
      event.stopPropagation();
    });
    form.addEventListener('focusout', () => this.form === form && this.commit());
    this.host.appendChild(form);
    input.select();
  }

  commit(): void {
    const { apply } = this;
    this.close();
    apply?.();
  }

  close(): void {
    const { form } = this;
    // Cleared first: removing a focused element fires focusout.
    this.form = this.apply = undefined;
    form?.remove();
  }
}

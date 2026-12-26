type Child = Node | string | null | undefined | false;

interface Props {
  class?: string;
  text?: string;
  /** Trusted markup only: our own icons. */
  html?: string;
  onclick?: (event: MouseEvent) => void;
  attrs?: Record<string, string>;
}

/** Creates an element. Enough for our menus, so we do not need a UI framework. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.class) element.className = props.class;
  if (props.html) element.innerHTML = props.html;
  if (props.text !== undefined) element.textContent = props.text;
  if (props.onclick) element.addEventListener('click', props.onclick as EventListener);
  for (const [name, value] of Object.entries(props.attrs ?? {})) element.setAttribute(name, value);
  for (const child of children) if (child) element.append(child);
  return element;
}

interface ButtonOptions {
  icon?: string;
  kind?: 'main' | 'plain' | 'round';
  onclick: () => void;
  id?: string;
}

export function button(label: string, { icon, kind = 'plain', onclick, id }: ButtonOptions): HTMLButtonElement {
  const round = kind === 'round';
  const attrs: Record<string, string> = { type: 'button' };
  if (round) attrs['aria-label'] = label;
  if (id) attrs['data-id'] = id;
  return el(
    'button',
    { class: `button ${kind}`, onclick, attrs },
    icon ? el('span', { class: 'icon', html: icon }) : null,
    round ? null : el('span', { text: label }),
  );
}

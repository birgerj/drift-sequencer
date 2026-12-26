import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Icon } from './controls';

const openRows = new Set<string>();

/** Have a row open when its screen is shown next. */
export function openRow(id: string): void {
  openRows.add(id);
}

/** A closed row that says what is set; tap to open. Stays open while switching tracks. */
export function More({ id, title, summary, children }: { id: string; title: string; summary: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(openRows.has(id));
  return (
    <section class={`more-row row-${id} ${open ? 'open' : ''}`}>
      <button
        type="button"
        class="more-head"
        aria-expanded={open}
        onClick={() => {
          if (open) openRows.delete(id);
          else openRows.add(id);
          setOpen(!open);
        }}
      >
        <b>{title}</b>
        <span class="more-summary">{open ? '' : summary}</span>
        <Icon name="forward" size={16} />
      </button>
      {open && <div class="more-body">{children}</div>}
    </section>
  );
}

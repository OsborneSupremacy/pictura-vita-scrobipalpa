import { useRef } from 'react';
import { toIso, type Window } from '../layout';
import { zoomPresets } from './zoomRange';

interface Props {
  /** The whole timeline, which decides both the presets and how far they reach. */
  bounds: Window;
  onChoose: (window: Window) => void;
  /** Opens the dialog for a range typed by hand. */
  onCustom: () => void;
}

/**
 * Picking a zoom: a short list of recent windows, or a custom range.
 *
 * `<details>` for the same reason the category filter uses one — a disclosure that closes
 * itself, with no outside-click handling to get wrong. Unlike that filter, a menu is done
 * with once something is picked, so each choice shuts it.
 *
 * A timeline shorter than a year has no presets to offer, and a dropdown holding one item
 * is worse than the button it replaced: there it stays a button straight to the dialog.
 */
export function ZoomMenu({ bounds, onChoose, onCustom }: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  const presets = zoomPresets(bounds);

  if (presets.length === 0) {
    return (
      <button type="button" onClick={onCustom}>
        Zoom to dates…
      </button>
    );
  }

  const close = () => {
    if (menu.current) menu.current.open = false;
  };

  return (
    <details className="filter zoom-menu" ref={menu}>
      <summary>Zoom to dates</summary>

      <div className="filter-panel zoom-menu-panel">
        {presets.map(preset => (
          <button
            key={preset.years}
            type="button"
            onClick={() => {
              close();
              onChoose(preset.window);
            }}
          >
            {preset.label}
            <span className="muted">from {toIso(preset.window.floor)}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => {
            close();
            onCustom();
          }}
        >
          Custom…
        </button>
      </div>
    </details>
  );
}

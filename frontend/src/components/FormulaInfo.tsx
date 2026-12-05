'use client';

import { useId, useRef } from 'react';
import { Icon } from './identity/Icon';

/** Keep formula help attached to its label, including inside scrolling tables. */
export function FormulaInfo({ label, formula }: { label: string; formula: string }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLSpanElement>(null);

  function show() {
    if (trigger.current && tooltip.current) tooltip.current.showPopover({ source: trigger.current });
  }

  return <span className="formula-info"
    onPointerLeave={event => {
      if (event.pointerType === 'mouse' && !trigger.current?.matches(':focus-visible')) tooltip.current?.hidePopover();
    }}>
    <button ref={trigger} type="button" className="formula-info__trigger"
      aria-label={`Ver fórmula · ${label}`} aria-describedby={id} popoverTarget={id} popoverTargetAction="show"
      onPointerEnter={event => { if (event.pointerType === 'mouse') show(); }}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show(); }}
      onBlur={() => tooltip.current?.hidePopover()}>
      <Icon name="info" size={14} />
    </button>
    <span ref={tooltip} id={id} className="formula-info__tooltip" role="tooltip" popover="auto">{formula}</span>
  </span>;
}

'use client';

import { useState } from 'react';

/**
 * Odometer-style digits, after React Bits' <Counter> (duration 0.5, bounce 0.3),
 * done with CSS transitions instead of a JS spring.
 *
 * Each place is a 0–9 wheel: every numeral sits one cell above/below its
 * neighbour and takes the shortest way round to its new slot, so 0 → 9 rolls
 * one step rather than spinning through the whole column. The spring is the
 * `ease-counter` curve (a CSS `linear()` sampling of the spring) in globals.css.
 *
 * Styling is inherited — font, size, colour and line-height all come from the
 * parent, so this drops into existing markup without changing its look. Each
 * cell is sized by an invisible "0", so a digit changing never changes width
 * and nothing around it shifts.
 */
export default function RollingNumber({ value }: { value: string }) {
  const chars = value.split('');
  return (
    <span className="inline-flex">
      <span className="sr-only">{value}</span>
      {chars.map((ch, i) =>
        /\d/.test(ch) ? (
          // Keyed by place from the right, so gaining a digit (99 → 100)
          // doesn't remount the ones/tens wheels mid-roll.
          <RollingDigit key={chars.length - i} digit={Number(ch)} />
        ) : (
          <span key={`c${chars.length - i}`} aria-hidden>{ch}</span>
        )
      )}
    </span>
  );
}

// Signed distance (in cells) from `shown` to numeral `n` on a 10-slot wheel,
// in -4..5 — the same wrap React Bits uses.
function wheelOffset(n: number, shown: number) {
  const offset = (10 + n - shown) % 10;
  return offset > 5 ? offset - 10 : offset;
}

function RollingDigit({ digit }: { digit: number }) {
  // Track the previous digit (render-time state update, no effect needed) so
  // numerals that wrap around the back of the wheel can skip their transition
  // instead of streaking across the visible cell.
  const [current, setCurrent] = useState(digit);
  const [previous, setPrevious] = useState(digit);
  if (digit !== current) {
    setPrevious(current);
    setCurrent(digit);
  }

  return (
    <span aria-hidden className="relative inline-block overflow-hidden tabular-nums">
      {/* Sizer: fixes the cell's width/height to one numeral in the parent's font */}
      <span className="invisible">0</span>
      {Array.from({ length: 10 }, (_, n) => {
        const from = wheelOffset(n, previous);
        const to = wheelOffset(n, current);
        const wraps = from * to < 0; // jumped from one side of the window to the other
        return (
          <span
            key={n}
            className={`absolute inset-0 flex items-center justify-center ${
              wraps ? 'transition-none' : 'transition-transform duration-500 ease-counter motion-reduce:transition-none'
            }`}
            style={{ transform: `translateY(${to * 100}%)` }}
          >
            {n}
          </span>
        );
      })}
    </span>
  );
}

'use client';

import type { ReactNode } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';

interface Props {
  title: string;
  open: boolean;
  onClose: () => void;
  isDesktop: boolean;
  /** Phones: open at a fixed tall height (for long, scrolling lists). */
  tall?: boolean;
  children: ReactNode;
}

/**
 * One tool window. Desktop: a panel beside the menu that sizes to its content
 * (up to the viewport) and leaves the rest of the globe clickable. Phones: a
 * swipe-to-dismiss bottom sheet.
 */
export default function TrackerWindow({ title, open, onClose, isDesktop, tall, children }: Props) {
  if (isDesktop) {
    if (!open) return null;
    return (
      <section aria-label={title} className="pointer-events-none absolute top-20 bottom-6 left-24 z-20 flex w-96 items-start">
        <div className="pointer-events-auto flex max-h-full min-h-0 w-full flex-col border border-white/10 bg-black/80 backdrop-blur-md">
          <WindowHeader title={title} onClose={onClose} />
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </div>
      </section>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-black/50 opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-300 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 data-[swiping]:duration-0" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end">
          <Drawer.Popup
            className={`flex w-full flex-col border-t border-white/10 bg-[#0a0a0a] pb-[env(safe-area-inset-bottom,0px)] text-white outline-none [transform:translateY(var(--drawer-swipe-movement-y,0px))] transition-transform duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-[swiping]:transition-none data-[starting-style]:[transform:translateY(100%)] data-[ending-style]:[transform:translateY(100%)] data-[ending-style]:duration-300 ${
              tall ? 'h-[80dvh]' : 'max-h-[80dvh]'
            }`}
          >
            <div className="flex shrink-0 justify-center pt-2.5" aria-hidden>
              <span className="h-1 w-10 rounded-full bg-white/25" />
            </div>
            <WindowHeader title={title} onClose={onClose} drawer />
            <Drawer.Content className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">{children}</Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function WindowHeader({ title, onClose, drawer }: { title: string; onClose: () => void; drawer?: boolean }) {
  const Title = drawer ? Drawer.Title : 'h2';
  return (
    <div className="flex shrink-0 items-center justify-between border-b border-white/10 py-1.5 pr-1.5 pl-4">
      <Title className="font-mono text-[10px] font-black uppercase tracking-[0.25em] text-zinc-300">{title}</Title>
      <button
        type="button"
        onClick={onClose}
        aria-label={`Close ${title}`}
        className="flex h-8 w-8 items-center justify-center text-zinc-500 transition-colors hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

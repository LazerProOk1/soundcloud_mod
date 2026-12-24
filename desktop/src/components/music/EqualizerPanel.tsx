import * as Popover from '@radix-ui/react-popover';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from '../../lib/icons';
import { EqualizerBoard, EqualizerControls, useEqName } from './equalizer/EqualizerBoard';

/** The equalizer over the player bar; `children` is the button that opens it. */
export const EqualizerPanel = React.memo(function EqualizerPanel({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        {/* The glass itself is what opens: glass inside a box that is being cut has nothing to blur. */}
        <Popover.Content
          side="top"
          align="end"
          // Clear of the whole bar: over it the play button would be half covered.
          sideOffset={32}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          aria-label={t('eq.title')}
          className="app-surface z-[200] w-[640px] max-w-[95vw] rounded-[26px] outline-none"
        >
          <div className="scrollbar-hide max-h-[calc(var(--radix-popover-content-available-height)-2px)] overflow-y-auto p-5">
            <div className="mb-4 flex items-center justify-between gap-4 px-1">
              <div className="min-w-0">
                <h2 className="text-[20px] font-bold tracking-[-0.03em] text-white">
                  {t('eq.title')}
                </h2>
                <Chosen />
              </div>
              <div className="flex items-center gap-2">
                <EqualizerControls />
                <Popover.Close
                  aria-label={t('common.close')}
                  className="ui-icon press grid h-9 w-9 cursor-pointer place-items-center rounded-full text-white/65 hover:text-white"
                >
                  <X size={17} />
                </Popover.Close>
              </div>
            </div>
            <EqualizerBoard />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});

const Chosen = () => <p className="truncate text-[13px] text-white/60">{useEqName()}</p>;

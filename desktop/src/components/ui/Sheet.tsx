import * as Dialog from '@radix-ui/react-dialog';
import type React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from '../../lib/icons';
import './pop.css';
import './sheet.css';

/** The first field, or the window itself: a ring around the close button is not what it opens for. */
function focusInside(event: Event) {
  event.preventDefault();
  const sheet = event.currentTarget as HTMLElement;
  (sheet.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea') ?? sheet).focus();
}

/**
 * The one window over the page: a title, a body that scrolls inside its rounded corners, and a
 * footer that stays.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  desc,
  width = 520,
  footer,
  trigger,
  onOpenAutoFocus,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  desc?: React.ReactNode;
  width?: number;
  footer?: React.ReactNode;
  /** The button that opens it, when the window lives beside it. */
  trigger?: React.ReactNode;
  onOpenAutoFocus?: (event: Event) => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-veil" />
        <Dialog.Content
          className="sheet app-surface"
          style={{ width }}
          onOpenAutoFocus={onOpenAutoFocus ?? focusInside}
          // Without a description of its own the window must not promise one to a screen reader.
          {...(desc ? {} : { 'aria-describedby': undefined })}
        >
          <header className="flex items-start gap-6 px-7 pt-6 pb-5">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[26px] font-bold leading-tight tracking-[-0.035em] text-white">
                {title}
              </Dialog.Title>
              {desc && (
                <Dialog.Description className="mt-1.5 text-[14px] leading-relaxed text-pretty text-white/70">
                  {desc}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              aria-label={t('common.close')}
              className="ui-icon -mt-1 -mr-2.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/65 hover:text-white cursor-pointer"
            >
              <X size={20} />
            </Dialog.Close>
          </header>
          <div className="sheet-body">{children}</div>
          {footer && <footer className="sheet-foot">{footer}</footer>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

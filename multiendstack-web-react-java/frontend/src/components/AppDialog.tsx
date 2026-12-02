import type { ReactNode } from 'react';
import { UiDialog } from '@/ui';

export function AppDialog({
  title,
  className = '',
  busy,
  width,
  onClose,
  children,
}: {
  title: string;
  className?: string;
  busy?: boolean;
  width?: string | number;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <UiDialog title={title} className={className} busy={busy} width={width} onClose={onClose}>
      {children}
    </UiDialog>
  );
}

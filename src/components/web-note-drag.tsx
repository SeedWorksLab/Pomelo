import type { ReactNode } from 'react';

export interface WebNoteDragProps {
  children: ReactNode;
  onHover: (x: number, y: number) => void;
  onCancel: () => void;
  onDrop: (x: number, y: number) => Promise<void>;
}

export function WebNoteDrag({ children }: WebNoteDragProps) {
  return <>{children}</>;
}

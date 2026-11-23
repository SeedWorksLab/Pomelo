import type { ReactNode } from 'react';

export interface WebNoteDragProps {
  children: ReactNode;
  onDrop: (x: number, y: number) => Promise<void>;
}

export function WebNoteDrag({ children }: WebNoteDragProps) {
  return <>{children}</>;
}

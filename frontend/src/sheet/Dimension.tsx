import type { CSSProperties } from 'react';

export interface DimensionProps {
  label: string;
  orientation?: 'horizontal' | 'vertical';
  length?: number | string;
  accent?: boolean;
  className?: string;
}

export function Dimension({
  label,
  orientation = 'horizontal',
  length,
  accent = false,
  className,
}: DimensionProps) {
  const style: CSSProperties | undefined =
    length !== undefined
      ? ({
          '--dim-length': typeof length === 'number' ? `${length}px` : length,
        } as CSSProperties)
      : undefined;

  const classes = [
    'dimension',
    orientation === 'vertical' ? 'dimension--vertical' : 'dimension--horizontal',
    accent ? 'dimension--accent' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style}>
      <span className="dimension__line" aria-hidden="true" />
      <span className="type-meta dimension__label">{label}</span>
    </div>
  );
}

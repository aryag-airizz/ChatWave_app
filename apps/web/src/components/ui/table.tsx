import type { TableHTMLAttributes, HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/** Tables scroll sideways inside their card on narrow screens instead of breaking the page. */
interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Keeps the first column readable on narrow screens. Turn off when the first column is a short number. */
  wideFirstColumn?: boolean;
}

export function Table({ className, wideFirstColumn = true, ...props }: TableProps) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full text-left text-sm', wideFirstColumn && '[&_td:first-child]:min-w-44', className)} {...props} />
    </div>
  );
}

export function Th({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn('border-b border-border px-4 py-2.5 text-xs font-medium whitespace-nowrap text-muted first:pl-5 last:pr-5', className)} {...props} />;
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('border-b border-border px-4 py-3 align-middle first:pl-5 last:pr-5', className)} {...props} />;
}

export function Tr({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('last:[&>td]:border-b-0', className)} {...props} />;
}

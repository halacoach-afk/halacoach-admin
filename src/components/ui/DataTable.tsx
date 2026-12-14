import type {ReactNode} from 'react';
import {cn} from '@/lib/cn';

export function DataTable({
  columns,
  children,
  footer,
  pagination,
  className,
  tableClassName,
  columnWidths,
  columnHeaderClassNames,
  fit = false,
}: {
  columns: ReactNode[];
  children: ReactNode;
  footer?: ReactNode;
  /** Renders below the scrollable table as a sticky-feeling footer (e.g. PaginationBar). */
  pagination?: ReactNode;
  className?: string;
  tableClassName?: string;
  /** Optional column widths; prefer content-sized columns when omitted. */
  columnWidths?: string[];
  columnHeaderClassNames?: (string | undefined)[];
  /**
   * Keep the table inside its card and allow cell text to wrap.
   * Wide data grids should leave this off so they scroll horizontally instead.
   */
  fit?: boolean;
}) {
  return (
    <div
      className={cn(
        'max-w-full overflow-hidden rounded-2xl border border-border bg-card',
        className,
      )}>
      <div className="min-w-0 overflow-x-auto overflow-y-hidden">
        <table
          className={cn(
            // Fill the card; grow past 100% when nowrap content needs horizontal scroll.
            'w-full text-left text-sm',
            columnWidths?.length
              ? 'table-fixed'
              : fit
                ? 'min-w-0 table-auto'
                : 'min-w-max table-auto',
            // Keep body cells compact; headers must stay fully readable (never ellipsis/crop).
            !fit && '[&_td]:whitespace-nowrap',
            '[&_th]:min-w-max [&_th]:overflow-visible [&_th]:whitespace-nowrap',
            tableClassName,
          )}>
          {columnWidths?.length ? (
            <colgroup>
              {columnWidths.map((width, index) => (
                <col key={index} style={{width}} />
              ))}
            </colgroup>
          ) : null}
          <thead className="border-b border-border bg-muted/60 text-muted-foreground">
            <tr>
              {columns.map((col, index) => (
                <th
                  key={index}
                  className={cn(
                    'relative min-w-max whitespace-nowrap px-4 py-3 font-semibold',
                    columnHeaderClassNames?.[index],
                  )}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
          {footer ? <tfoot>{footer}</tfoot> : null}
        </table>
      </div>
      {pagination}
    </div>
  );
}

export function FilterBar({children, className}: {children: ReactNode; className?: string}) {
  return (
    <div className={cn('mb-4 flex min-w-0 flex-wrap items-center gap-2 gap-y-3', className)}>
      {children}
    </div>
  );
}

import React, { Fragment } from 'react';

/**
 * Spec 037: tabla semántica en escritorio que pasa automáticamente a tarjetas etiquetadas en celular (< 768px).
 */
export function ResponsiveTable({
  caption,
  columns = [],
  rows = [],
  rowKey,
  renderDetail = null,
  isExpanded = null,
  className = '',
}) {
  return (
    <div className={`ff-table-wrap ${className}`.trim()}>
      <table className="ff-responsive-table data-table">
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {columns.map(col => (
              <th key={col.key} scope="col" className={col.align ? `ff-align-${col.align}` : undefined}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const key = typeof rowKey === 'function' ? rowKey(row, index) : row?.id ?? index;
            const expanded = typeof isExpanded === 'function' ? Boolean(isExpanded(row, index)) : false;
            return (
              <Fragment key={key}>
                <tr className={expanded ? 'is-expanded' : undefined}>
                  {columns.map(col => (
                    <td
                      key={col.key}
                      data-label={col.label}
                      className={col.align ? `ff-align-${col.align}` : undefined}
                    >
                      {typeof col.render === 'function' ? col.render(row, index) : (row?.[col.key] ?? '—')}
                    </td>
                  ))}
                </tr>
                {expanded && typeof renderDetail === 'function' && (
                  <tr className="ff-responsive-table__detail">
                    <td colSpan={columns.length}>{renderDetail(row, index)}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

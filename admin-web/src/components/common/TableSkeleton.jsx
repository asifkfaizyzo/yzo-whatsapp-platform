// admin-web/src/components/common/TableSkeleton.jsx (do not remove this comment)
import { TABLE_CONFIG } from '../../config/tableConfig';

const getSkeletonWidth = (index) => {
  const widths = ['70%', '85%', '60%', '90%', '50%', '75%'];
  return widths[index % widths.length];
};

const TableSkeleton = ({ rows = 5, columns = [] }) => {
  const { styles, heights } = TABLE_CONFIG;
  const skeletonColumns = columns.length > 0
    ? columns
    : Array(6).fill(null).map((_, i) => ({ key: `col-${i}` }));

  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr
          key={`skeleton-row-${rowIndex}`}
          className={`${styles.skeleton.row} ${rowIndex % 2 === 0 ? styles.row.even : styles.row.odd} ${styles.row.base}`}
          style={{ height: `${heights.bodyRow}px` }}
        >
          <td className={styles.cell.base}>
            <div className="h-4 w-6 bg-slate-200 rounded" />
          </td>
          {skeletonColumns.map((col, colIndex) => (
            <td key={`skeleton-cell-${rowIndex}-${colIndex}`} className={styles.cell.base}>
              <div className={styles.skeleton.cell} style={{ width: getSkeletonWidth(colIndex) }} />
            </td>
          ))}
          <td className={`${styles.cell.base} ${styles.cell.center}`}>
            <div className="flex items-center justify-center gap-2">
              <div className="h-6 w-6 bg-slate-200 rounded-md" />
              <div className="h-6 w-6 bg-slate-200 rounded-md" />
            </div>
          </td>
        </tr>
      ))}
    </>
  );
};

export default TableSkeleton;
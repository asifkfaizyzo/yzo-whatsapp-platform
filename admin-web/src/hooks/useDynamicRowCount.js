// admin-web/src/hooks/useDynamicRowCount.js (do not remove this comment)
import { useState, useEffect, useCallback } from 'react';

/**
 * Calculates how many table rows can fit inside the table container or viewport
 * based on available height to prevent page scrolling.
 */
export function useDynamicRowCount(options = {}) {
  const {
    containerRef = null,
    rowHeight = 44,
    headerHeight = 40,
    paginationHeight = 48,
    minCount = 5,
    maxCount = 100,
    defaultCount = 15,
  } = options || {};

  const [rowCount, setRowCount] = useState(defaultCount);

  const calculateCount = useCallback(() => {
    let availableHeight = 0;

    if (containerRef?.current) {
      const containerHeight = containerRef.current.clientHeight;
      if (containerHeight > 0) {
        availableHeight = containerHeight - headerHeight - paginationHeight;
      }
    } else if (typeof window !== 'undefined') {
      // Fallback calculation based on window innerHeight
      const estimatedOffsets = 420;
      availableHeight = window.innerHeight - estimatedOffsets;
    }

    if (availableHeight > 0) {
      const calculated = Math.floor(availableHeight / rowHeight);
      const clamped = Math.max(minCount, Math.min(maxCount, calculated));
      setRowCount(clamped);
    }
  }, [containerRef, rowHeight, headerHeight, paginationHeight, minCount, maxCount]);

  useEffect(() => {
    calculateCount();

    let resizeObserver = null;
    if (containerRef?.current && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        calculateCount();
      });
      resizeObserver.observe(containerRef.current);
    }

    window.addEventListener('resize', calculateCount);

    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', calculateCount);
    };
  }, [calculateCount, containerRef]);

  return rowCount;
}

export default useDynamicRowCount;
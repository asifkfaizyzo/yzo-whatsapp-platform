// admin-web/src/components/common/Pagination.jsx (do not remove this comment)
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MoreHorizontal } from 'lucide-react';
import { TABLE_CONFIG } from '../../config/tableConfig';

const Pagination = ({ currentPage, setCurrentPage, totalItems, rowsPerPage }) => {
  const { pagination } = TABLE_CONFIG.styles;
  const totalPages = Math.max(1, Math.ceil((totalItems || 0) / (rowsPerPage || 1)));

  if (totalItems === 0) return null;

  const WINDOW = 3;
  const JUMP = 3;

  const computeWindowStart = (page) => {
    if (totalPages <= WINDOW) return 1;
    let start = page - 1;
    if (start < 1) start = 1;
    if (start > totalPages - WINDOW + 1) start = totalPages - WINDOW + 1;
    return start;
  };

  const windowStart = computeWindowStart(currentPage);
  const windowEnd = Math.min(totalPages, windowStart + WINDOW - 1);
  const pages = [];
  for (let p = windowStart; p <= windowEnd; p++) pages.push(p);

  const goPrev = () => {
    if (currentPage > 1) setCurrentPage(currentPage - 1);
  };

  const goNext = () => {
    if (currentPage < totalPages) setCurrentPage(currentPage + 1);
  };

  const jumpBackward = () => setCurrentPage(Math.max(currentPage - JUMP, 1));
  const jumpForward = () => setCurrentPage(Math.min(currentPage + JUMP, totalPages));

  const btnBase = 'h-8 w-8 flex items-center justify-center rounded-lg text-sm transition-all duration-200 select-none';
  const btnInactive = 'text-slate-500 hover:bg-slate-100 hover:text-[#125FE2]';
  const btnActive = 'bg-[#125FE2] text-white shadow-md shadow-blue-200 font-semibold';
  const btnNav = 'p-1.5 rounded-lg border border-[#E5E9F0] bg-white text-slate-500 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-[#E5E9F0] transition-all';

  const startItem = (currentPage - 1) * rowsPerPage + 1;
  const endItem = Math.min(currentPage * rowsPerPage, totalItems);

  return (
    <div className={`flex w-full items-center justify-between px-4 py-3 select-none ${pagination.wrapper}`}>
      <div className="hidden sm:flex items-center gap-3 text-xs font-medium text-slate-500">
        <span>
          Showing <span className="text-slate-900 font-semibold tnum">{startItem}-{endItem}</span> of <span className="text-slate-900 tnum">{totalItems}</span>
        </span>
        <span className="text-slate-300">|</span>
        <span>
          Page <span className="text-[#125FE2] font-bold tnum">{currentPage}</span> of <span className="text-slate-900 tnum">{totalPages}</span>
        </span>
      </div>
      <div className="flex items-center gap-2 mx-auto sm:mx-0">
        <button onClick={() => setCurrentPage(1)} disabled={currentPage === 1} className={btnNav} title="First Page" type="button">
          <ChevronsLeft size={16} />
        </button>
        <button onClick={goPrev} disabled={currentPage === 1} className={btnNav} title="Previous Page" type="button">
          <ChevronLeft size={16} />
        </button>
        <div className="flex items-center gap-1 px-2">
          {windowStart > 1 && (
            <button
              onClick={jumpBackward}
              className={`${btnBase} text-slate-400 hover:text-[#125FE2] hover:bg-[#125FE2]/[0.07]`}
              title={`Jump back ${JUMP} pages`}
              type="button"
            >
              <MoreHorizontal size={16} />
            </button>
          )}
          {pages.map((page) => {
            const active = page === currentPage;
            return (
              <button
                key={page}
                onClick={() => setCurrentPage(page)}
                className={`${btnBase} tnum ${active ? btnActive : btnInactive}`}
                type="button"
              >
                {page}
              </button>
            );
          })}
          {windowEnd < totalPages && (
            <button
              onClick={jumpForward}
              className={`${btnBase} text-slate-400 hover:text-[#125FE2] hover:bg-[#125FE2]/[0.07]`}
              title={`Jump forward ${JUMP} pages`}
              type="button"
            >
              <MoreHorizontal size={16} />
            </button>
          )}
        </div>
        <button onClick={goNext} disabled={currentPage === totalPages} className={btnNav} title="Next Page" type="button">
          <ChevronRight size={16} />
        </button>
        <button onClick={() => setCurrentPage(totalPages)} disabled={currentPage === totalPages} className={btnNav} title="Last Page" type="button">
          <ChevronsRight size={16} />
        </button>
      </div>
    </div>
  );
};

export default Pagination;
// admin-web/src/config/tableConfig.js (do not remove this comment)
export const TABLE_CONFIG = {
  heights: {
    headerRow: 44,
    bodyRow: 56,
    pagination: 52,
  },

  rowBreakpoints: {
    1440: 13,
    1080: 10,
    900: 9,
    800: 8,
    0: 5,
  },

  styles: {
    container: {
      wrapper: 'h-full flex flex-col bg-white rounded-xl border border-[#E5E9F0] overflow-hidden',
    },

    header: {
      row: 'bg-[#F5F7FB] text-slate-500 text-left border-b border-[#E5E9F0]',
      cell: 'px-3 py-3 font-medium text-[11px] uppercase tracking-wider whitespace-nowrap',
      sortIcon: {
        active: 'text-[#125FE2]',
        inactive: 'text-slate-300',
      },
      resizeHandle: 'absolute right-0 top-0 h-full w-[3px] cursor-col-resize bg-transparent hover:bg-[#125FE2] transition-colors',
    },

    row: {
      base: 'border-b border-[#EEF1F6] transition-colors duration-150',
      even: 'bg-white',
      odd: 'bg-white',
      hover: 'hover:bg-[#125FE2]/[0.04]',
      clickable: 'cursor-pointer',
      disabled: 'opacity-60',
      height: 'h-[56px]',
    },

    cell: {
      base: 'px-3 py-2 align-middle',
      primary: 'font-medium text-slate-900',
      secondary: 'text-slate-600',
      muted: 'text-slate-500 text-[13px]',
      center: 'text-center',
    },

    pagination: {
      wrapper: 'flex-shrink-0 border-t border-[#E5E9F0] bg-[#F8FAFD]',
    },

    actions: {
      container: 'flex items-center justify-center gap-0.5 whitespace-nowrap',
      button: {
        base: 'p-1.5 rounded-lg transition-all',
        view: 'text-slate-400 hover:text-[#125FE2] hover:bg-[#125FE2]/[0.08]',
        edit: 'text-slate-400 hover:text-amber-600 hover:bg-amber-50',
        suspend: 'text-slate-400 hover:text-orange-600 hover:bg-orange-50',
        activate: 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50',
        delete: 'text-slate-400 hover:text-rose-600 hover:bg-rose-50',
      },
    },

    badges: {
      base: 'inline-flex items-center gap-1.5 px-2 py-[3px] rounded-md text-xs font-medium border whitespace-nowrap',
      dot: 'w-1.5 h-1.5 rounded-full flex-shrink-0',
      tones: {
        emerald: 'bg-emerald-50/70 text-emerald-700 border-emerald-200/80',
        blue: 'bg-[#125FE2]/[0.07] text-[#125FE2] border-[#125FE2]/20',
        amber: 'bg-amber-50/70 text-amber-700 border-amber-200/80',
        rose: 'bg-rose-50/70 text-rose-700 border-rose-200/80',
        slate: 'bg-slate-100/80 text-slate-600 border-slate-200/80',
      },
      dots: {
        emerald: 'bg-emerald-500',
        blue: 'bg-[#125FE2]',
        amber: 'bg-amber-500',
        rose: 'bg-rose-500',
        slate: 'bg-slate-400',
      },
    },

    skeleton: {
      row: 'animate-pulse',
      cell: 'h-4 bg-slate-200 rounded',
    },

    emptyState: {
      container: 'flex-1 flex flex-col items-center justify-center py-12 px-4',
      iconWrapper: 'w-14 h-14 rounded-xl bg-[#125FE2]/[0.07] flex items-center justify-center mb-4',
      icon: 'text-[#125FE2]/60',
      title: 'font-display text-xl font-semibold text-slate-800 mb-1 text-center',
      subtitle: 'text-sm text-slate-400 text-center max-w-sm',
    },
  },
};

export const getRowBgClass = (index, isDisabled = false) => {
  const { row } = TABLE_CONFIG.styles;
  const bgClass = index % 2 === 0 ? row.even : row.odd;
  const disabledClass = isDisabled ? row.disabled : '';
  return `${row.base} ${bgClass} ${row.hover} ${disabledClass}`.trim();
};

export const getClickableRowClass = (index, isDisabled = false) => {
  const { row } = TABLE_CONFIG.styles;
  return `${getRowBgClass(index, isDisabled)} ${row.clickable}`.trim();
};

export const formatDate = (dateString) => {
  if (!dateString) return '—';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export default TABLE_CONFIG;
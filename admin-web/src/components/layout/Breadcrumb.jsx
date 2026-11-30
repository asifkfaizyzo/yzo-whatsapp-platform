// admin-web/src/components/layout/Breadcrumb.jsx (do not remove this comment)
import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { useMenuStore } from '../../store/useMenuStore';

export const Breadcrumb = () => {
  const { breadcrumbs } = useMenuStore();

  if (!breadcrumbs || breadcrumbs.length === 0) {
    return null;
  }

  return (
    <nav aria-label="Breadcrumb" className="flex items-center space-x-1.5 text-xs mx-2 text-slate-500">
      <Link
        to="/dashboard"
        className="flex items-center gap-1 text-slate-400 hover:text-[#125FE2] transition-colors duration-150"
      >
        <Home className="w-3.5 h-3.5" />
      </Link>
      
      {breadcrumbs.map((crumb, idx) => {
        const isLast = idx === breadcrumbs.length - 1;
        return (
          <React.Fragment key={crumb.path || idx}>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />
            {isLast ? (
              <span className="font-semibold text-slate-800 tracking-tight truncate max-w-[200px]">
                {crumb.label}
              </span>
            ) : (
              <Link
                to={crumb.path}
                className="hover:text-[#125FE2] transition-colors duration-150 truncate max-w-[160px]"
              >
                {crumb.label}
              </Link>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};

export default Breadcrumb;
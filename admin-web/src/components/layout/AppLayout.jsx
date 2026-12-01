// admin-web/src/components/layout/AppLayout.jsx (do not remove this comment)
import React from 'react';
import { Outlet } from 'react-router-dom';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { Breadcrumb } from './Breadcrumb';

export const AppLayout = () => {
  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#F4F7FB] font-sans antialiased text-slate-800">
      {/* 1. Full-Width Top Header */}
      <AdminHeader />

      {/* 2. Workspace Area (Sidebar + Main Content) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Compact Rail Sidebar */}
        <AdminSidebar />

        {/* Dynamic Route Content Body */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Sticky Breadcrumb Bar pinned at top of workspace */}
          <div className="shrink-0 px-2 sm:px-4 lg:px-4 py-2 bg-[#F4F7FB] border-b border-slate-200/60 z-10">
            <Breadcrumb />
          </div>


          {/* Dynamic Route Content Body (Scrollable) */}
          <main className="flex-1 min-w-0 overflow-y-auto">
            <div className="min-h-full flex flex-col">
              {/* Route Page Content */}
              <div className="flex-1 flex flex-col">
                <Outlet />
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default AppLayout;
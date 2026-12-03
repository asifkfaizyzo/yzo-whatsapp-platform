// admin-web/src/components/layout/AdminHeader.jsx (do not remove this comment)
import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBars,
  faBell,
  faClock,
  faCalendarDays,
  faRightFromBracket,
  faShieldHalved,
  faUserShield,
  faChevronDown,
  faArrowUpRightFromSquare,
  faGear,
} from '@fortawesome/free-solid-svg-icons';
import { useAdminAuthStore } from '../../store/useAdminAuthStore';
import { useMenuStore } from '../../store/useMenuStore';

export const AdminHeader = () => {
  const navigate = useNavigate();
  const { user, logout } = useAdminAuthStore();
  const { toggleMobileOpen } = useMenuStore();

  const [currentDateTime, setCurrentDateTime] = useState(new Date());
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const profileRef = useRef(null);
  const notificationsRef = useRef(null);

  // Live real-time clock (updates every 10 seconds)
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentDateTime(new Date());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(e.target)) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    try {
      if (logout) {
        await logout();
      }
      navigate('/login');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  // Format date and time
  const formattedDate = currentDateTime.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const formattedTime = currentDateTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // Initials for avatar
  const adminName = user?.name || user?.fullName || 'Super Admin';
  const adminEmail = user?.email || 'admin@sudoreply.com';
  const initials = adminName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 select-none">
      {/* Left Section: Mobile Trigger & Brand Logo */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggleMobileOpen}
          className="md:hidden p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors focus:outline-none"
          aria-label="Toggle Navigation"
        >
          <FontAwesomeIcon icon={faBars} className="w-5 h-5" />
        </button>

        <Link to="/dashboard" className="flex items-center gap-3 focus:outline-none">
          <img
            src="/sudo_bg.png"
            alt="SudoReply Logo"
            className="h-10 w-auto object-contain"
          />
        </Link>
      </div>

      {/* Right Section: Time & Date, Notifications, Profile */}
      <div className="flex items-center gap-2.5 sm:gap-4 flex-shrink-0">
        {/* Live Date / Time Badge */}
        <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-600 text-xs font-medium">
          <FontAwesomeIcon icon={faCalendarDays} className="w-3.5 h-3.5 text-[#125FE2]" />
          <span>{formattedDate}</span>
          <span className="text-slate-300">•</span>
          <FontAwesomeIcon icon={faClock} className="w-3.5 h-3.5 text-slate-400" />
          <span>{formattedTime}</span>
        </div>

        {/* Notifications Dropdown */}
        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              setNotificationsOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            className={`relative p-2 rounded-lg transition-colors focus:outline-none ${
              notificationsOpen
                ? 'bg-blue-50 text-[#125FE2]'
                : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
            }`}
            aria-label="Notifications"
          >
            <FontAwesomeIcon icon={faBell} className="w-4 h-4" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#125FE2] ring-2 ring-white" />
          </button>

          <AnimatePresence>
            {notificationsOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50"
              >
                <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Notifications</span>
                  <Link
                    to="/notifications"
                    onClick={() => setNotificationsOpen(false)}
                    className="text-[11px] font-semibold text-[#125FE2] hover:underline"
                  >
                    View all
                  </Link>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-50 text-xs">
                  <div className="p-3 hover:bg-slate-50/70 transition-colors cursor-pointer">
                    <p className="font-semibold text-slate-800 text-[11px]">System Health Normal</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">All WhatsApp gateway workers are operating smoothly.</p>
                    <span className="text-[10px] text-slate-400 mt-1 block">Just now</span>
                  </div>
                </div>

                <div className="p-2 border-t border-slate-100 text-center bg-slate-50">
                  <Link
                    to="/notifications"
                    onClick={() => setNotificationsOpen(false)}
                    className="text-[11px] font-medium text-slate-600 hover:text-[#125FE2] flex items-center justify-center gap-1"
                  >
                    Manage alerts <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="w-3 h-3" />
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Super Admin Profile Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotificationsOpen(false);
            }}
            className="flex items-center gap-2 p-1 pl-1.5 pr-2 rounded-xl hover:bg-slate-100 transition-colors focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-[#125FE2] font-bold text-xs flex items-center justify-center shadow-xs">
              {initials}
            </div>

            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-semibold text-slate-800 leading-tight truncate max-w-[120px]">
                {adminName}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">Super Admin</span>
            </div>

            <FontAwesomeIcon icon={faChevronDown} className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${profileOpen ? 'rotate-180' : ''}`} />
          </button>

          <AnimatePresence>
            {profileOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50 p-1.5"
              >
                {/* User Info Header */}
                <div className="p-2.5 border-b border-slate-100">
                  <p className="text-xs font-bold text-slate-800 truncate">{adminName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{adminEmail}</p>
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-md w-fit">
                    <FontAwesomeIcon icon={faUserShield} className="w-3 h-3" />
                    <span>Master Super Admin</span>
                  </div>
                </div>

                {/* Menu Links */}
                <div className="py-1">
                  <Link
                    to="/settings"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    <FontAwesomeIcon icon={faGear} className="w-3.5 h-3.5 text-slate-400" />
                    <span>System Settings</span>
                  </Link>

                  <Link
                    to="/audit-logs"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    <FontAwesomeIcon icon={faShieldHalved} className="w-3.5 h-3.5 text-slate-400" />
                    <span>Security & Audit</span>
                  </Link>
                </div>

                {/* Logout Button */}
                <div className="pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-lg transition-colors font-medium text-left"
                  >
                    <FontAwesomeIcon icon={faRightFromBracket} className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};

export default AdminHeader;
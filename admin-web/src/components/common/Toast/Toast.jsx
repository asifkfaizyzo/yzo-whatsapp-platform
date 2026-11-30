// admin-web/src/components/common/Toast/Toast.jsx (do not remove this comment)
import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { 
  CheckCircle2, 
  AlertCircle, 
  AlertTriangle, 
  Info, 
  X 
} from 'lucide-react';

const toastConfig = {
  success: {
    icon: CheckCircle2,
    iconColor: 'text-emerald-500',
    iconBg: 'bg-emerald-50',
    borderColor: 'border-emerald-200',
    progressBar: 'bg-emerald-500',
    defaultTitle: 'Success',
  },
  error: {
    icon: AlertCircle,
    iconColor: 'text-rose-500',
    iconBg: 'bg-rose-50',
    borderColor: 'border-rose-200',
    progressBar: 'bg-rose-500',
    defaultTitle: 'Error',
  },
  warning: {
    icon: AlertTriangle,
    iconColor: 'text-amber-500',
    iconBg: 'bg-amber-50',
    borderColor: 'border-amber-200',
    progressBar: 'bg-amber-500',
    defaultTitle: 'Warning',
  },
  info: {
    icon: Info,
    iconColor: 'text-[#125FE2]',
    iconBg: 'bg-blue-50',
    borderColor: 'border-blue-200',
    progressBar: 'bg-[#125FE2]',
    defaultTitle: 'Information',
  },
};

export const Toast = ({ id, type = 'info', title, message, duration = 4000, onClose, action }) => {
  const config = toastConfig[type] || toastConfig.info;
  const IconComponent = config.icon;

  useEffect(() => {
    if (duration > 0) {
      const timer = setTimeout(() => {
        onClose(id);
      }, duration);
      return () => clearTimeout(timer);
    }
  }, [id, duration, onClose]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -16, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.92, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', damping: 25, stiffness: 350 }}
      className={`relative w-80 sm:w-96 bg-white rounded-xl shadow-xl border ${config.borderColor} overflow-hidden pointer-events-auto flex flex-col`}
    >
      <div className="p-3.5 flex items-start gap-3">
        {/* Type Icon Badge */}
        <div className={`p-2 rounded-lg ${config.iconBg} ${config.iconColor} flex-shrink-0 mt-0.5`}>
          <IconComponent className="w-4 h-4" />
        </div>

        {/* Content Area */}
        <div className="flex-1 min-w-0 pr-1">
          {title ? (
            <h4 className="text-xs font-bold text-slate-800 tracking-tight leading-snug">
              {title}
            </h4>
          ) : null}
          <p className="text-xs text-slate-600 leading-relaxed break-words font-normal mt-0.5">
            {message}
          </p>

          {/* Action Button */}
          {action && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => {
                  action.onClick?.();
                  onClose(id);
                }}
                className="text-xs font-semibold text-[#125FE2] hover:underline transition-all"
              >
                {action.label}
              </button>
            </div>
          )}
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={() => onClose(id)}
          className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors flex-shrink-0"
          aria-label="Close notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Animated Linear Progress Bar */}
      {duration > 0 && (
        <div className="w-full h-1 bg-slate-100 overflow-hidden">
          <motion.div
            initial={{ width: '100%' }}
            animate={{ width: '0%' }}
            transition={{ duration: duration / 1000, ease: 'linear' }}
            className={`h-full ${config.progressBar}`}
          />
        </div>
      )}
    </motion.div>
  );
};

export default Toast;
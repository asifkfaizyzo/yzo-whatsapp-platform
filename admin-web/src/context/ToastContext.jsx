// admin-web/src/context/ToastContext.jsx (do not remove this comment)
import React, { createContext, useContext, useState, useCallback } from 'react';
import { ToastContainer } from '../components/common/Toast';

const ToastContext = createContext(null);

let toastIdCounter = 0;

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((toastData) => {
    const id = ++toastIdCounter;
    
    let newToast;
    if (typeof toastData === 'string') {
      newToast = {
        id,
        message: toastData,
        type: 'info',
        duration: 4000,
      };
    } else {
      newToast = {
        id,
        type: toastData.type || 'info',
        title: toastData.title,
        message: toastData.message || '',
        duration: toastData.duration !== undefined ? toastData.duration : 4000,
        action: toastData.action,
      };
    }

    setToasts((prev) => [...prev, newToast]);
    return id;
  }, []);

  React.useEffect(() => {
    const handleGlobalToast = (e) => {
      if (e?.detail) {
        addToast(e.detail);
      }
    };
    window.addEventListener('app-toast', handleGlobalToast);
    return () => window.removeEventListener('app-toast', handleGlobalToast);
  }, [addToast]);


  // Standard showToast(message, type, duration)
  const showToast = useCallback((messageOrObj, type = 'info', duration = 4000) => {
    if (typeof messageOrObj === 'object') {
      return addToast(messageOrObj);
    }
    return addToast({ message: messageOrObj, type, duration });
  }, [addToast]);

  // Convenience helper functions
  const success = useCallback((message, duration = 4000, title) => {
    return addToast({ message, type: 'success', duration, title });
  }, [addToast]);

  const error = useCallback((message, duration = 5000, title) => {
    return addToast({ message, type: 'error', duration, title });
  }, [addToast]);

  const warning = useCallback((message, duration = 4500, title) => {
    return addToast({ message, type: 'warning', duration, title });
  }, [addToast]);

  const info = useCallback((message, duration = 4000, title) => {
    return addToast({ message, type: 'info', duration, title });
  }, [addToast]);

  const value = {
    toasts,
    showToast,
    addToast,
    removeToast,
    success,
    error,
    warning,
    info,
    toast: {
      success,
      error,
      warning,
      info,
      show: showToast,
    },
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onClose={removeToast} />
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

export default ToastContext;
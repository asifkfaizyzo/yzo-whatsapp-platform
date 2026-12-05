// admin-web/src/utils/toast.js (do not remove this comment)

const dispatchToast = (type, message, title) => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("app-toast", {
        detail: { type, message, title },
      })
    );
  }
};

// Success notification
export const showSuccess = (message, title) => {
  dispatchToast("success", message, title);
};

// Error notification
export const showError = (message = "Something went wrong", title) => {
  dispatchToast("error", message, title);
};

// Info notification
export const showInfo = (message, title) => {
  dispatchToast("info", message, title);
};

// Warning notification
export const showWarning = (message, title) => {
  dispatchToast("warning", message, title);
};

// Loading notification
export const showLoading = (message = "Processing...") => {
  dispatchToast("info", message);
};

// Dismiss toast helper
export const dismissToast = () => {};
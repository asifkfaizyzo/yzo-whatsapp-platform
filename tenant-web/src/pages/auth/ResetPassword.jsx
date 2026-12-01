// tenant-web/src/pages/auth/ResetPassword.jsx (do not remove this comment)
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { resetPasswordTenant, firstPasswordChangeTenant } from "../../api/auth";
import { CheckCircle2, RefreshCw, KeyRound, ShieldAlert } from "lucide-react";
import { useFormHandler } from "../../hooks/useFormHandler";
import {
  resetPasswordSchema,
  firstPasswordChangeSchema,
} from "../../validations/auth.validation";
import FormError from "../../components/FormError";
import { useAuthStore } from "../../store/useAuthStore";

/**
 * Forced Password Change for Admin-created tenants on first login
 */
function ForcedPasswordChangeForm() {
  const navigate = useNavigate();
  const [success, setSuccess] = useState(false);

  const {
    register,
    onSubmit,
    generalError,
    formState: { errors, isSubmitting },
  } = useFormHandler({
    schema: firstPasswordChangeSchema,
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
    onSubmitService: (data) =>
      firstPasswordChangeTenant(data.currentPassword, data.newPassword),
    onSuccess: () => {
      setSuccess(true);
      setTimeout(() => {
        navigate("/select-plan", { replace: true });
      }, 2000);
    },
  });

  return (
    <div className="max-w-md w-full space-y-8 card p-8 bg-white rounded-2xl shadow-sm border border-slate-100">
      <div className="text-center">
        <div className="mx-auto w-12 h-12 bg-[#EAF2FE] rounded-full flex items-center justify-center text-[#125EF2] border border-[#CFE0FD] mb-4">
          <KeyRound size={24} />
        </div>
        <h2 className="text-2xl font-bold text-slate-800">
          Change Temporary Password
        </h2>
        <p className="mt-2 text-sm text-[color:var(--muted)]">
          You must set a new password before accessing your account.
        </p>
      </div>

      {generalError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600 font-medium">
          {generalError}
        </div>
      )}

      {success ? (
        <div className="text-center space-y-4 animate-in zoom-in-95 duration-200 py-4">
          <div className="mx-auto w-12 h-12 bg-[#EAF2FE] rounded-full flex items-center justify-center text-[#125EF2] border border-[#CFE0FD]">
            <CheckCircle2 size={24} />
          </div>
          <p className="text-sm font-medium text-slate-800">
            Password updated successfully. Redirecting to plan selection...
          </p>
        </div>
      ) : (
        <form className="mt-6 space-y-5" onSubmit={onSubmit}>
          <div>
            <label className="label text-xs">Current Temporary Password</label>
            <input
              type="password"
              className={`input ${errors.currentPassword ? "border-red-500 focus:ring-red-200" : ""}`}
              placeholder="••••••••"
              {...register("currentPassword")}
              disabled={isSubmitting}
            />
            <FormError message={errors.currentPassword?.message} />
          </div>

          <div>
            <label className="label text-xs">New Password</label>
            <input
              type="password"
              className={`input ${errors.newPassword ? "border-red-500 focus:ring-red-200" : ""}`}
              placeholder="••••••••"
              {...register("newPassword")}
              disabled={isSubmitting}
            />
            <FormError message={errors.newPassword?.message} />
          </div>

          <div>
            <label className="label text-xs">Confirm New Password</label>
            <input
              type="password"
              className={`input ${errors.confirmPassword ? "border-red-500 focus:ring-red-200" : ""}`}
              placeholder="••••••••"
              {...register("confirmPassword")}
              disabled={isSubmitting}
            />
            <FormError message={errors.confirmPassword?.message} />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-primary w-full py-3 flex items-center justify-center gap-2 font-bold"
          >
            {isSubmitting ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              "Save and Continue"
            )}
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * Standard Email Reset Password Form (token from email URL)
 */
function TokenResetPasswordForm({ token }) {
  const navigate = useNavigate();
  const [success, setSuccess] = useState(false);

  const {
    register,
    onSubmit,
    generalError,
    formState: { errors, isSubmitting },
  } = useFormHandler({
    schema: resetPasswordSchema,
    defaultValues: {
      token: token || "",
      newPassword: "",
      confirmPassword: "",
    },
    onSubmitService: (data) =>
      resetPasswordTenant(
        data.token,
        data.newPassword,
        data.confirmPassword,
        "TENANT",
      ),
    onSuccess: () => {
      setSuccess(true);
      setTimeout(() => {
        navigate("/login", { replace: true });
      }, 2500);
    },
  });

  return (
    <div className="max-w-md w-full space-y-8 card p-8 bg-white rounded-2xl shadow-sm border border-slate-100">
      <div>
        <h2 className="text-center text-3xl font-bold text-slate-800">
          Reset Password
        </h2>
        <p className="mt-2 text-center text-sm text-[color:var(--muted)]">
          Please enter your new credentials below.
        </p>
      </div>

      {!token && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-700 font-medium flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Reset token is missing from the link URL.</span>
        </div>
      )}

      {generalError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600 font-medium">
          {generalError}
        </div>
      )}

      {success ? (
        <div className="text-center space-y-4 animate-in zoom-in-95 duration-200 py-4">
          <div className="mx-auto w-12 h-12 bg-[#EAF2FE] rounded-full flex items-center justify-center text-[#125EF2] border border-[#CFE0FD]">
            <CheckCircle2 size={24} />
          </div>
          <p className="text-sm font-medium text-slate-800">
            Password reset successfully! Redirecting you to login...
          </p>
        </div>
      ) : (
        <form className="mt-8 space-y-6" onSubmit={onSubmit}>
          <input type="hidden" {...register("token")} />

          <div className="space-y-4">
            <div>
              <label className="label text-xs">New Password</label>
              <input
                type="password"
                className={`input ${errors.newPassword ? "border-red-500 focus:ring-red-200" : ""}`}
                placeholder="••••••••"
                {...register("newPassword")}
                disabled={isSubmitting}
              />
              <FormError message={errors.newPassword?.message} />
            </div>

            <div>
              <label className="label text-xs">Confirm New Password</label>
              <input
                type="password"
                className={`input ${errors.confirmPassword ? "border-red-500 focus:ring-red-200" : ""}`}
                placeholder="••••••••"
                {...register("confirmPassword")}
                disabled={isSubmitting}
              />
              <FormError message={errors.confirmPassword?.message} />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !token}
            className="btn-primary w-full py-3 flex items-center justify-center gap-2 font-bold"
          >
            {isSubmitting ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              "Save Password"
            )}
          </button>
        </form>
      )}
    </div>
  );
}

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const user = useAuthStore((s) => s.user);

  // Authenticated forced password change if tenant has mustChangePassword flag and no URL token
  const isForcedChange =
    !token &&
    (user?.mustChangePassword === true ||
      user?.access?.code === "PASSWORD_CHANGE_REQUIRED" ||
      user?.access?.passwordChangeOnly === true);

  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50">
      {isForcedChange ? (
        <ForcedPasswordChangeForm />
      ) : (
        <TokenResetPasswordForm token={token} />
      )}
    </div>
  );
}
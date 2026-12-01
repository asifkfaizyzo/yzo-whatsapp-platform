// tenant-web/src/pages/auth/Signup/comps/OAuthSetup.jsx (do not remove this comment)
import { useState, useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AtSign,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
  Check,
  X,
  User,
} from "lucide-react";
import FormError from "../../../../components/FormError";
import {
  checkUsername,
  setOAuthPassword,
  updateOnboardingProfile,
} from "../../../../api/auth";
import { useAuthStore } from "../../../../store/useAuthStore";

const schema = z
  .object({
    firstName: z.string().min(1, "First name is required").max(20, "First name must be under 20 characters"),
    lastName: z.string().min(1, "Last name is required").max(20, "Last name must be under 20 characters"),
    username: z
      .string()
      .min(4, "Username must be at least 4 characters")
      .max(25, "Username must be under 25 characters")
      .regex(/^[a-z0-9_]{4,25}$/, "Lowercase, numbers, underscores only"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Must contain at least one uppercase letter")
      .regex(/[0-9]/, "Must contain at least one number")
      .regex(/[!@#$%^&*]/, "Must contain at least one special character"),
    confirmPassword: z.string().min(8, "Confirm password is required"),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

// ── Password rule pills ──
const PASSWORD_RULES = [
  { key: "length",  label: "8+ chars",  test: (pw) => pw.length >= 8 },
  { key: "upper",   label: "Uppercase", test: (pw) => /[A-Z]/.test(pw) },
  { key: "number",  label: "Number",    test: (pw) => /[0-9]/.test(pw) },
  { key: "special", label: "Symbol",    test: (pw) => /[!@#$%^&*]/.test(pw) },
];

function PasswordRulePill({ valid, text }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-[3px] rounded-full border text-[11px] font-medium whitespace-nowrap transition-colors duration-200 ${
        valid
          ? "border-emerald-300 bg-emerald-50 text-emerald-600"
          : "border-slate-200 bg-slate-50 text-slate-400"
      }`}
    >
      {valid ? (
        <svg className="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      ) : (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
      )}
      {text}
    </span>
  );
}

// ── Username suggestions from name ──
function buildSuggestions(first = "", last = "") {
  const f = (first || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const l = (last || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!f && !l) return [];
  if (!l) return [`${f}_01`, `${f}123`, `the_${f}`].map((s) => s.slice(0, 25)).filter((s) => s.length >= 4 && s.length <= 25);
  if (!f) return [`${l}_01`, `${l}123`].map((s) => s.slice(0, 25)).filter((s) => s.length >= 4 && s.length <= 25);
  const candidates = [
    `${f}_${l}`,
    `${f}${l}`,
    `${f}_${l[0]}`,
    `${f[0]}_${l}`,
    `${f}${l}99`,
  ];
  return [...new Set(candidates)].map((s) => s.slice(0, 25)).filter((s) => s.length >= 4 && s.length <= 25);
}

export default function OAuthSetup({ mockMode, meta, userData, onContinue }) {
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [usernameStatus, setUsernameStatus] = useState(null);
  const [backendSuggestions, setBackendSuggestions] = useState([]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      firstName: userData.firstName || "",
      lastName: userData.lastName || "",
      username: "",
      password: "",
      confirmPassword: "",
    },
  });

  const username = watch("username");
  const pw = watch("password");
  const firstNameVal = watch("firstName");
  const lastNameVal = watch("lastName");

  // ── Name-based suggestions (live from OAuth profile) ──
  const nameSuggestions = useMemo(
    () => buildSuggestions(firstNameVal || userData.firstName, lastNameVal || userData.lastName),
    [firstNameVal, lastNameVal, userData.firstName, userData.lastName],
  );

  // ── Username duplication check ──
  useEffect(() => {
    if (!username || username.length < 4 || username.length > 25 || !/^[a-z0-9_]+$/.test(username)) {
      setUsernameStatus(null);
      setBackendSuggestions([]);
      return;
    }

    if (mockMode) {
      setUsernameStatus("available");
      return;
    }

    setUsernameStatus("checking");
    const timer = setTimeout(async () => {
      const res = await checkUsername(username);
      if (res.success) {
        if (res.data?.available) {
          setUsernameStatus("available");
          setBackendSuggestions([]);
        } else {
          setUsernameStatus("taken");
          setBackendSuggestions(res.data?.suggestions || []);
        }
      } else {
        setUsernameStatus(null);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [username, mockMode]);

  const onSubmit = async (data) => {
    setError("");
    if (!mockMode && usernameStatus === "taken") {
      setError("This username is already taken. Please choose another.");
      return;
    }
    setIsLoading(true);
    if (mockMode) {
      setTimeout(() => {
        setIsLoading(false);
        onContinue(data);
      }, 500);
      return;
    }
    try {
      const profileResult = await updateOnboardingProfile({
        firstName: data.firstName,
        lastName: data.lastName,
        username: data.username,
      });
      if (!profileResult.success) {
        setError(profileResult.message || "Failed to save username.");
        setIsLoading(false);
        return;
      }
      const pwResult = await setOAuthPassword(data.password);
      if (pwResult.success) {
        if (profileResult.data?.tenant) {
          const currentUser = useAuthStore.getState().user;
          const token = useAuthStore.getState().accessToken;
          if (currentUser) {
            useAuthStore.getState().login(
              {
                ...currentUser,
                ...profileResult.data.tenant,
              },
              token,
            );
          }
        }
        onContinue(data);
      } else {
        setError(pwResult.message || "Failed to set password.");
      }
    } catch (err) {
      setError(err.message || "Something went wrong.");
    }
    setIsLoading(false);
  };

  const displaySuggestions =
    usernameStatus === "taken" && backendSuggestions.length > 0
      ? backendSuggestions
      : nameSuggestions;

  // ── Fluid spacing values ──
  const spaceY = "clamp(6px, 1.4vh, 14px)";
  const smallGap = "clamp(4px, 1vh, 10px)";
  const tinyGap = "clamp(2px, 0.5vh, 6px)";

  return (
    <>
      <div style={{ marginBottom: spaceY }}>
        <h2 className="text-[1.3rem] font-bold text-slate-900 tracking-tight">
          {meta.title}
        </h2>
        <p className="text-[0.78rem] text-slate-400 mt-0.5">{meta.subtitle}</p>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        style={{ display: "flex", flexDirection: "column", gap: spaceY }}
      >
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600 font-medium">
            {error}
          </div>
        )}

        {/* Prefilled provider info */}
        <div className="rounded-xl bg-blue-50 border border-blue-100 px-3 py-2 text-[0.78rem] text-blue-700">
          Signed in as{" "}
          <span className="font-semibold">
            {userData.firstName} {userData.lastName}
          </span>{" "}
          ({userData.email})
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              className="block text-[0.78rem] font-medium text-slate-600"
              style={{ marginBottom: tinyGap }}
            >
              First name <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
                <User className="h-4 w-4" />
              </span>
              <input
                className={`sr-input pl-10 ${errors.firstName ? "sr-input-error" : ""}`}
                type="text"
                placeholder="Firstname"
                maxLength={20}
                {...register("firstName")}
              />
            </div>
            <FormError message={errors.firstName?.message} />
          </div>
          <div>
            <label
              className="block text-[0.78rem] font-medium text-slate-600"
              style={{ marginBottom: tinyGap }}
            >
              Last name <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
                <User className="h-4 w-4" />
              </span>
              <input
                className={`sr-input pl-10 ${errors.lastName ? "sr-input-error" : ""}`}
                type="text"
                placeholder="Lastname"
                maxLength={20}
                {...register("lastName")}
              />
            </div>
            <FormError message={errors.lastName?.message} />
          </div>
        </div>

        {/* ── Username ── */}
        <div>
          <label
            className="block text-[0.78rem] font-medium text-slate-600"
            style={{ marginBottom: tinyGap }}
          >
            Username <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
              <AtSign className="h-4 w-4" />
            </span>
            <input
              className={`sr-input pl-10 pr-10 ${errors.username ? "sr-input-error" : ""}`}
              type="text"
              placeholder="jane_doe"
              maxLength={25}
              {...register("username")}
            />
            {usernameStatus && (
              <span className="absolute inset-y-0 right-0 pr-3.5 flex items-center">
                {usernameStatus === "checking" && (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                )}
                {usernameStatus === "available" && (
                  <Check className="h-4 w-4 text-emerald-500" />
                )}
                {usernameStatus === "taken" && (
                  <X className="h-4 w-4 text-red-500" />
                )}
              </span>
            )}
          </div>
          <FormError message={errors.username?.message} />
          {usernameStatus === "taken" && (
            <p
              className="text-xs text-red-500 font-medium"
              style={{ marginTop: tinyGap }}
            >
              Username already taken. Try one of these:
            </p>
          )}

          {displaySuggestions.length > 0 && (
            <div
              className="sr-animate-fade-in-slide"
              style={{ marginTop: smallGap }}
            >
              {usernameStatus !== "taken" && (
                <p
                  className="text-xs text-slate-500"
                  style={{ marginBottom: tinyGap }}
                >
                  Suggestions:
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {displaySuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() =>
                      setValue("username", s, { shouldValidate: true })
                    }
                    className={`px-2.5 py-1 text-xs font-medium rounded-full border transition-colors ${
                      username === s
                        ? "border-[#125fe2] bg-[#125fe2] text-white"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-[#125fe2] hover:text-white hover:border-[#125fe2]"
                    }`}
                  >
                    @{s}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Password ── */}
        <div>
          <label
            className="block text-[0.78rem] font-medium text-slate-600"
            style={{ marginBottom: tinyGap }}
          >
            Password <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
              <Lock className="h-4 w-4" />
            </span>
            <input
              className={`sr-input pl-10 pr-11 ${errors.password ? "sr-input-error" : ""}`}
              type={showPw ? "text" : "password"}
              placeholder="••••••••"
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              tabIndex={-1}
              aria-label={showPw ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
            >
              {showPw ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          <FormError message={errors.password?.message} />

          {pw && (
            <div
              className="flex items-center gap-1.5 sr-animate-fade-in-slide"
              style={{ marginTop: smallGap }}
            >
              {PASSWORD_RULES.map((rule) => (
                <PasswordRulePill
                  key={rule.key}
                  valid={rule.test(pw)}
                  text={rule.label}
                />
              ))}
            </div>
          )}
        </div>

        {/* ── Confirm Password ── */}
        <div>
          <label
            className="block text-[0.78rem] font-medium text-slate-600"
            style={{ marginBottom: tinyGap }}
          >
            Confirm password <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
              <Lock className="h-4 w-4" />
            </span>
            <input
              className={`sr-input pl-10 pr-11 ${errors.confirmPassword ? "sr-input-error" : ""}`}
              type={showConfirm ? "text" : "password"}
              placeholder="••••••••"
              {...register("confirmPassword")}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              tabIndex={-1}
              aria-label={showConfirm ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
            >
              {showConfirm ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          <FormError message={errors.confirmPassword?.message} />
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="sr-btn-primary w-full flex gap-2 items-center justify-center"
          style={{ marginTop: tinyGap }}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              Continue <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </>
  );
}
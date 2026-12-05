// admin-web/src/pages/Tenants/comps/modals/CreateTenantModal.jsx (do not remove this comment)
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  User,
  Mail,
  Phone,
  Globe,
  Clock,
  Briefcase,
  Users,
  ExternalLink,
  MapPin,
  FileText,
  AtSign,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  AlertCircle,
  X,
  Loader2,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import {
  createTenant,
  checkTenantUsername,
  suggestTenantUsername,
} from '../../../../api/tenants';
import StyledSelect from '../../../../components/common/StyledSelect';
import {
  COUNTRIES,
  TIMEZONE_OPTIONS,
  COMPANY_SIZE_OPTIONS,
} from '../../tenant.constants';

const TABS = [
  { key: 'organization', label: 'Organization Details', step: '01', icon: Building2 },
  { key: 'admin', label: 'Administrator & Access', step: '02', icon: User },
];

// Mirrors the backend rule: lowercase letters, numbers, underscores only.
const USERNAME_REGEX = /^[a-z0-9_]{4,25}$/;

const INITIAL_FORM_DATA = {
  tenantName: '',
  country: 'India',
  timezone: 'Asia/Kolkata',
  industry: '',
  companySize: '',
  websiteUrl: '',
  address: '',
  useCase: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  username: '',
  passwordMode: 'GENERATE',
  password: '',
  sendWelcomeEmail: true,
};

// Derives the automatic username from the owner names, falling back to the email prefix.
const deriveUsername = ({ firstName, lastName, email }) => {
  const clean = (str) =>
    (str || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');

  const first = clean(firstName);
  const last = clean(lastName);

  let candidate = '';
  if (first && last) candidate = `${first}_${last}`;
  else if (first) candidate = first;
  else candidate = clean((email || '').split('@')[0]);

  return candidate.slice(0, 25).replace(/_+$/, '');
};

// Auto-prefixes https:// when a bare domain was typed.
const normalizeWebsiteUrl = (value) => {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

export default function CreateTenantModal({ isOpen, onClose, onTenantCreated }) {
  const [activeTab, setActiveTab] = useState('organization');
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);

  // False while username is auto-filled; becomes true once manually edited
  const [isUsernameManual, setIsUsernameManual] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState('idle');
  const [usernameSuggestions, setUsernameSuggestions] = useState([]);
  const [isSuggesting, setIsSuggesting] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [createdResult, setCreatedResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const scrollBodyRef = useRef(null);

  const countryOptions = useMemo(
    () =>
      COUNTRIES.map((c) => ({
        value: c.name,
        label: c.name,
        meta: c.dialCode,
        searchText: `${c.name} ${c.code} ${c.dialCode}`,
      })),
    []
  );

  const selectedCountryDialCode = useMemo(() => {
    const found = COUNTRIES.find((c) => c.name === formData.country);
    return found?.dialCode || '+91';
  }, [formData.country]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('organization');
      setErrorMessage('');
      setCreatedResult(null);
      setCopied(false);
      setIsUsernameManual(false);
      setUsernameStatus('idle');
      setUsernameSuggestions([]);
      setIsSuggesting(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeTab, createdResult]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, createdResult]);

  const fetchSuggestions = async (fn, ln, em) => {
    const firstName = (fn !== undefined ? fn : formData.firstName).trim();
    const lastName = (ln !== undefined ? ln : formData.lastName).trim();
    const email = (em !== undefined ? em : formData.email).trim();
    if (!firstName && !lastName && !email) return;

    setIsSuggesting(true);
    try {
      const res = await suggestTenantUsername({ firstName, lastName, email });
      if (res.success && Array.isArray(res.data?.suggestions)) {
        setUsernameSuggestions(res.data.suggestions);
      }
    } catch {
      // Ignore suggestion fetch failures gracefully
    } finally {
      setIsSuggesting(false);
    }
  };

  // Live database-backed availability check with debounce
  useEffect(() => {
    if (!isOpen) return;
    const clean = (formData.username || '').trim();
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (!USERNAME_REGEX.test(clean)) {
      setUsernameStatus('invalid');
      return;
    }

    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const res = await checkTenantUsername(clean);
        if (res.success) {
          if (res.data?.available) {
            setUsernameStatus('available');
          } else {
            setUsernameStatus('taken');
            fetchSuggestions(formData.firstName, formData.lastName, formData.email);
          }
        } else {
          setUsernameStatus('idle');
        }
      } catch {
        setUsernameStatus('idle');
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [formData.username, isOpen]);

  if (!isOpen) return null;

  const handleInputChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      // Live username auto-fill until the admin edits the username directly
      if (
        !isUsernameManual &&
        (field === 'firstName' || field === 'lastName' || field === 'email')
      ) {
        next.username = deriveUsername(next);
      }
      return next;
    });
    if (errorMessage) setErrorMessage('');
  };

  // Names: digits stripped live, capped at 30 characters
  const handleNameChange = (field, value) => {
    handleInputChange(field, value.replace(/[0-9]/g, '').slice(0, 30));
  };

  // Phone: digits only, capped at 10 digits
  const handlePhoneChange = (value) => {
    handleInputChange('phone', value.replace(/\D/g, '').slice(0, 10));
  };

  // Username: lowercase, valid charset only, capped at 25 characters
  const handleUsernameChange = (value) => {
    const filtered = value
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 25);
    setIsUsernameManual(filtered.length > 0);
    setFormData((prev) => ({ ...prev, username: filtered }));
    if (errorMessage) setErrorMessage('');
  };

  // Auto-prefix https:// on blur
  const handleWebsiteBlur = () => {
    const normalized = normalizeWebsiteUrl(formData.websiteUrl);
    if (normalized !== formData.websiteUrl) {
      setFormData((prev) => ({ ...prev, websiteUrl: normalized }));
    }
  };

  const handleAutoSuggestUsername = async () => {
    setIsUsernameManual(false);
    setIsSuggesting(true);
    try {
      const res = await suggestTenantUsername({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim(),
      });

      if (res.success && Array.isArray(res.data?.suggestions) && res.data.suggestions.length > 0) {
        const topSuggestion = res.data.suggestions[0];
        setFormData((prev) => ({ ...prev, username: topSuggestion }));
        setUsernameSuggestions(res.data.suggestions);
        setUsernameStatus('available');
      } else {
        const fallback = deriveUsername(formData);
        setFormData((prev) => ({ ...prev, username: fallback }));
      }
    } catch {
      const fallback = deriveUsername(formData);
      setFormData((prev) => ({ ...prev, username: fallback }));
    } finally {
      setIsSuggesting(false);
    }
    if (errorMessage) setErrorMessage('');
  };

  const handleSelectSuggestion = (suggestion) => {
    setIsUsernameManual(true);
    setFormData((prev) => ({ ...prev, username: suggestion }));
    setUsernameStatus('available');
    if (errorMessage) setErrorMessage('');
  };

  const validateOrganizationTab = () => {
    if (formData.tenantName.trim().length < 2) {
      setErrorMessage('Workspace / Organization name is required (minimum 2 characters).');
      return false;
    }
    if (!formData.country.trim()) {
      setErrorMessage('Country is required.');
      return false;
    }
    return true;
  };

  const validateAdminTab = () => {
    if (formData.firstName.trim().length < 2) {
      setErrorMessage('First name must be at least 2 characters.');
      return false;
    }
    if (formData.lastName.trim().length < 2) {
      setErrorMessage('Last name is required (minimum 2 characters).');
      return false;
    }
    if (!formData.email.trim()) {
      setErrorMessage('Administrator email is required.');
      return false;
    }
    if (formData.phone.length !== 10) {
      setErrorMessage('Phone number must be exactly 10 digits.');
      return false;
    }
    const cleanUsername = formData.username.trim();
    if (!cleanUsername) {
      setErrorMessage('Username is required.');
      return false;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setErrorMessage(
        'Username must be 4 to 25 characters and contain only lowercase letters, numbers, and underscores.'
      );
      return false;
    }
    if (usernameStatus === 'taken') {
      setErrorMessage('The chosen username is already taken. Please choose an available suggestion.');
      return false;
    }
    if (usernameStatus === 'checking') {
      setErrorMessage('Please wait while username availability is verified.');
      return false;
    }
    if (
      formData.passwordMode === 'TYPE' &&
      (!formData.password || formData.password.length < 8)
    ) {
      setErrorMessage('Initial password must be at least 8 characters long.');
      return false;
    }
    return true;
  };

  const handleNextTab = () => {
    setErrorMessage('');
    if (validateOrganizationTab()) {
      setActiveTab('admin');
    }
  };

  const handleEnterAdvance = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleNextTab();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!validateOrganizationTab()) {
      setActiveTab('organization');
      return;
    }
    if (!validateAdminTab()) {
      setActiveTab('admin');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        tenantName: formData.tenantName.trim(),
        country: formData.country.trim(),
        timezone: formData.timezone?.trim() || 'Asia/Kolkata',
        industry: formData.industry.trim() || undefined,
        companySize: formData.companySize || undefined,
        websiteUrl: normalizeWebsiteUrl(formData.websiteUrl) || undefined,
        address: formData.address.trim() || undefined,
        useCase: formData.useCase.trim() || undefined,
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: `${selectedCountryDialCode} ${formData.phone}`,
        username: formData.username.trim(),
        passwordMode: formData.passwordMode,
        sendWelcomeEmail: formData.sendWelcomeEmail,
      };

      if (formData.passwordMode === 'TYPE') {
        payload.password = formData.password;
      }

      const response = await createTenant(payload);
      const data = response?.data || response;
      setCreatedResult(data);
    } catch (err) {
      const msg =
        err.response?.data?.message || err.message || 'Failed to create tenant.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyPassword = () => {
    const pwd =
      createdResult?.credentials?.tempPassword ||
      createdResult?.credentials?.temporaryPassword;
    if (!pwd) return;
    navigator.clipboard.writeText(pwd);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFinish = () => {
    if (createdResult?.tenant) {
      onTenantCreated?.(createdResult.tenant);
    }
    handleClose();
  };

  const handleClose = () => {
    if (isSubmitting) return;
    setFormData(INITIAL_FORM_DATA);
    setCreatedResult(null);
    setErrorMessage('');
    setShowPassword(false);
    setCopied(false);
    setIsUsernameManual(false);
    setUsernameStatus('idle');
    setUsernameSuggestions([]);
    setIsSuggesting(false);
    onClose();
  };

  const isOrgStepReady = Boolean(
    formData.tenantName.trim() && formData.country.trim()
  );

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
        onClick={handleClose}
      >
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
        />

        {/* Modal Dialog — Locked Height so Tabs Never Jump */}
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 10 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] w-full max-w-2xl h-[620px] max-h-[88vh] min-h-[480px] shrink-0 flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div className="px-6 pt-5 pb-3.5 bg-white border-b border-slate-200/80 shrink-0 space-y-3.5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    createdResult
                      ? 'bg-emerald-50 border-emerald-200/80 text-emerald-600'
                      : 'bg-[#125FE2]/10 border-[#125FE2]/20 text-[#125FE2]'
                  }`}
                >
                  {createdResult ? (
                    <ShieldCheck size={20} />
                  ) : (
                    <Building2 size={20} />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 tracking-tight truncate">
                    {createdResult
                      ? 'Tenant Workspace Provisioned'
                      : 'Create New Tenant'}
                  </h2>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {createdResult
                      ? 'Save and share the initial sign-in credentials below.'
                      : 'Configure organization profile and primary administrator access.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={createdResult ? handleFinish : handleClose}
                disabled={isSubmitting}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 disabled:opacity-40"
              >
                <X size={18} />
              </button>
            </div>

            {/* Recessed Dock-Style Step / Tab Bar */}
            {!createdResult && (
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200/70">
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;
                  const showCompletedCheck =
                    tab.key === 'organization' &&
                    activeTab === 'admin' &&
                    isOrgStepReady;

                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setErrorMessage('');
                        setActiveTab(tab.key);
                      }}
                      className={`relative flex-1 py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors focus:outline-none select-none ${
                        isActive
                          ? 'text-white'
                          : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="createTenantModalTab"
                          transition={{
                            type: 'spring',
                            stiffness: 420,
                            damping: 32,
                          }}
                          className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
                        />
                      )}

                      <Icon size={14} className="relative z-10 shrink-0" />
                      <span className="relative z-10">{tab.label}</span>

                      {showCompletedCheck ? (
                        <CheckCircle2
                          size={13}
                          className="relative z-10 text-emerald-300 shrink-0"
                        />
                      ) : (
                        <span
                          className={`relative z-10 px-1.5 py-0.5 rounded text-[10px] font-semibold tnum ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-200/75 text-slate-500'
                          }`}
                        >
                          {tab.step}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Scrollable Body (Stable Gutter) */}
          <div
            ref={scrollBodyRef}
            className="flex-1 min-h-0 overflow-y-scroll [scrollbar-gutter:stable] p-5 sm:p-6 bg-[#F8FAFC]"
          >
            {createdResult ? (
              /* Success & Credentials Display Step */
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-3.5 bg-emerald-50/90 border border-emerald-200/80 rounded-2xl text-emerald-800 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-emerald-900">
                      Organization workspace created successfully.
                    </span>
                    <p className="text-emerald-700 mt-0.5 leading-relaxed">
                      {createdResult?.welcomeEmail?.queued
                        ? 'A welcome email with temporary login credentials has been queued for delivery.'
                        : 'Share the initial credentials below directly with the tenant administrator.'}
                    </p>
                  </div>
                </div>

                {/* Summary Card */}
                <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
                  <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                    <ShieldCheck size={14} className="text-emerald-600" />
                    <span>Workspace &amp; Administrator Summary</span>
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/60 flex flex-col gap-1">
                      <span className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5">
                        <Building2 size={12} className="text-[#125FE2]" />
                        Workspace Name
                      </span>
                      <span className="text-xs font-semibold text-slate-800 block truncate">
                        {createdResult.tenant?.tenantName || '—'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/60 flex flex-col gap-1">
                      <span className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5">
                        <User size={12} className="text-[#125FE2]" />
                        Administrator
                      </span>
                      <span className="text-xs font-semibold text-slate-800 block truncate">
                        {[
                          createdResult.tenant?.firstName,
                          createdResult.tenant?.lastName,
                        ]
                          .filter(Boolean)
                          .join(' ') || '—'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/60 flex flex-col gap-1">
                      <span className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5">
                        <AtSign size={12} className="text-[#125FE2]" />
                        Username &amp; Email
                      </span>
                      <span className="text-xs font-medium text-slate-800 block truncate">
                        <span className="font-mono text-[#125FE2] font-semibold">
                          @{createdResult.tenant?.username}
                        </span>{' '}
                        · {createdResult.tenant?.email}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/60 flex flex-col gap-1">
                      <span className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5">
                        <Globe size={12} className="text-[#125FE2]" />
                        Region &amp; Phone
                      </span>
                      <span className="text-xs font-medium text-slate-800 block truncate tnum">
                        {createdResult.tenant?.country} ({createdResult.tenant?.phone})
                      </span>
                    </div>
                  </div>

                  {/* Temporary Password Vault Box */}
                  <div className="pt-3 border-t border-slate-100">
                    <span className="text-xs font-semibold text-slate-700 block mb-1.5">
                      Temporary Initial Password
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-10 bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3.5 flex items-center font-mono text-xs font-semibold text-slate-900 select-all overflow-x-auto">
                        {createdResult.credentials?.tempPassword ||
                          createdResult.credentials?.temporaryPassword ||
                          '(Specified by Administrator)'}
                      </div>

                      {(createdResult.credentials?.tempPassword ||
                        createdResult.credentials?.temporaryPassword) && (
                        <button
                          type="button"
                          onClick={handleCopyPassword}
                          className="h-10 px-3.5 text-xs font-semibold text-[#125FE2] bg-[#125FE2]/[0.08] hover:bg-[#125FE2]/[0.14] border border-[#125FE2]/25 rounded-xl transition-colors inline-flex items-center gap-1.5 shrink-0"
                        >
                          {copied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copied ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-amber-700 mt-2 leading-relaxed">
                      Save this password now—it will not be shown in plain text
                      again. The administrator will be prompted to set a
                      permanent password on first login.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* Multi-Tab Creation Form */
              <form
                id="create-tenant-form"
                onSubmit={handleSubmit}
                className="space-y-4"
              >
                {errorMessage && (
                  <div className="flex items-center gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs font-medium">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {/* TAB 1: Organization Details */}
                {activeTab === 'organization' && (
                  <div className="space-y-4">
                    {/* Required Core Workspace Card */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                          <Building2 size={14} className="text-[#125FE2]" />
                          <span>Workspace Identity &amp; Region</span>
                        </h4>
                        <span className="text-[11px] text-slate-400">
                          Required fields <span className="text-rose-500">*</span>
                        </span>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Workspace / Organization Name{' '}
                          <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <Building2
                            size={15}
                            className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          />
                          <input
                            type="text"
                            required
                            value={formData.tenantName}
                            onChange={(e) =>
                              handleInputChange('tenantName', e.target.value.slice(0, 60))
                            }
                            onKeyDown={handleEnterAdvance}
                            placeholder="e.g. Reliance Retail or Apex Technologies"
                            className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {/* Searchable Country Portal Select */}
                        <StyledSelect
                          label="Country"
                          required
                          icon={Globe}
                          searchable
                          searchPlaceholder="Search country or dial code..."
                          highlightActive={false}
                          value={formData.country}
                          onChange={(val) => handleInputChange('country', val)}
                          options={countryOptions}
                          placeholder="Select country..."
                        />

                        {/* Timezone Portal Select */}
                        <StyledSelect
                          label="Default Timezone"
                          icon={Clock}
                          highlightActive={false}
                          value={formData.timezone}
                          onChange={(val) => handleInputChange('timezone', val)}
                          options={TIMEZONE_OPTIONS}
                          placeholder="Select timezone..."
                        />
                      </div>
                    </div>

                    {/* Optional Profile Card */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                          <Briefcase size={14} className="text-[#125FE2]" />
                          <span>Organization Profile</span>
                        </h4>
                        <span className="text-[11px] text-slate-400">
                          Optional metadata
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Industry{' '}
                            <span className="text-slate-400 font-normal">
                              (Optional)
                            </span>
                          </label>
                          <div className="relative">
                            <Briefcase
                              size={15}
                              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            />
                            <input
                              type="text"
                              value={formData.industry}
                              onChange={(e) =>
                                handleInputChange('industry', e.target.value)
                              }
                              onKeyDown={handleEnterAdvance}
                              placeholder="e.g. Healthcare, FinTech"
                              className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                            />
                          </div>
                        </div>

                        <StyledSelect
                          label="Company Size"
                          optional
                          icon={Users}
                          highlightActive={false}
                          value={formData.companySize}
                          onChange={(val) =>
                            handleInputChange('companySize', val)
                          }
                          options={COMPANY_SIZE_OPTIONS}
                          placeholder="Select size..."
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Website URL{' '}
                            <span className="text-slate-400 font-normal">
                              (Optional)
                            </span>
                          </label>
                          <div className="relative">
                            <ExternalLink
                              size={15}
                              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            />
                            <input
                              type="text"
                              value={formData.websiteUrl}
                              onChange={(e) =>
                                handleInputChange('websiteUrl', e.target.value)
                              }
                              onBlur={handleWebsiteBlur}
                              onKeyDown={handleEnterAdvance}
                              placeholder="example.com"
                              className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                            />
                          </div>
                          <span className="text-[11px] text-slate-400 mt-1 block">
                            https:// is prefixed automatically if omitted.
                          </span>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Primary Use Case{' '}
                            <span className="text-slate-400 font-normal">
                              (Optional)
                            </span>
                          </label>
                          <div className="relative">
                            <FileText
                              size={15}
                              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            />
                            <input
                              type="text"
                              value={formData.useCase}
                              onChange={(e) =>
                                handleInputChange('useCase', e.target.value)
                              }
                              onKeyDown={handleEnterAdvance}
                              placeholder="e.g. Customer Support Automation"
                              className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Physical Address{' '}
                          <span className="text-slate-400 font-normal">
                            (Optional)
                          </span>
                        </label>
                        <div className="relative">
                          <MapPin
                            size={15}
                            className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          />
                          <input
                            type="text"
                            value={formData.address}
                            onChange={(e) =>
                              handleInputChange('address', e.target.value)
                            }
                            onKeyDown={handleEnterAdvance}
                            placeholder="Headquarters street address, city, state"
                            className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: Administrator & Access */}
                {activeTab === 'admin' && (
                  <div className="space-y-4">
                    {/* Administrator Identity Card */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                          <User size={14} className="text-[#125FE2]" />
                          <span>Primary Administrator Contact</span>
                        </h4>
                        <span className="text-[11px] text-slate-400">
                          Owner account details
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            First Name <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <User
                              size={15}
                              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            />
                            <input
                              type="text"
                              required
                              value={formData.firstName}
                              onChange={(e) =>
                                handleNameChange('firstName', e.target.value)
                              }
                              placeholder="First name"
                              className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Last Name <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <User
                              size={15}
                              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            />
                            <input
                              type="text"
                              required
                              value={formData.lastName}
                              onChange={(e) =>
                                handleNameChange('lastName', e.target.value)
                              }
                              placeholder="Last name"
                              className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Admin Email <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <Mail
                              size={15}
                              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            />
                            <input
                              type="email"
                              required
                              value={formData.email}
                              onChange={(e) =>
                                handleInputChange('email', e.target.value)
                              }
                              placeholder="admin@domain.com"
                              className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Phone Number <span className="text-rose-500">*</span>
                          </label>
                          {/* Dial code badge syncs with selected Country */}
                          <div className="flex items-center w-full h-10 bg-white border border-slate-200/80 rounded-xl focus-within:ring-2 focus-within:ring-[#125FE2]/20 focus-within:border-[#125FE2] transition-all">
                            <Phone
                              size={15}
                              className="text-slate-400 ml-3 shrink-0 pointer-events-none"
                            />
                            <span className="ml-2.5 text-xs font-semibold text-slate-500 font-mono tnum shrink-0 select-none">
                              {selectedCountryDialCode}
                            </span>
                            <span className="w-px h-4 bg-slate-200 mx-2 shrink-0" />
                            <input
                              type="tel"
                              inputMode="numeric"
                              required
                              value={formData.phone}
                              onChange={(e) => handlePhoneChange(e.target.value)}
                              placeholder="9876543210"
                              className="flex-1 min-w-0 h-full pr-3 text-xs bg-transparent border-0 text-slate-900 placeholder:text-slate-400 tnum focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Credentials & Security Card */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                          <KeyRound size={14} className="text-[#125FE2]" />
                          <span>Sign-In Credentials &amp; Onboarding</span>
                        </h4>
                        <span className="text-[11px] text-slate-400">
                          Access configuration
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-xs font-semibold text-slate-700">
                            Admin Username{' '}
                            <span className="text-rose-500">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={handleAutoSuggestUsername}
                            disabled={isSuggesting}
                            className="inline-flex items-center gap-1 h-6 px-2.5 rounded-lg bg-[#125FE2]/[0.08] hover:bg-[#125FE2]/[0.14] border border-[#125FE2]/25 text-[11px] font-semibold text-[#125FE2] transition-colors disabled:opacity-50"
                          >
                            {isSuggesting ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Sparkles size={11} />
                            )}
                            <span>Auto-suggest</span>
                          </button>
                        </div>
                        <div className="relative">
                          <AtSign
                            size={15}
                            className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          />
                          <input
                            type="text"
                            required
                            maxLength={25}
                            value={formData.username}
                            onChange={(e) => handleUsernameChange(e.target.value)}
                            placeholder="e.g. john_doe"
                            className={`w-full h-10 pl-9 pr-9 text-xs font-mono bg-white border rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-all ${
                              usernameStatus === 'available'
                                ? 'border-emerald-300 focus:ring-emerald-500/15 focus:border-emerald-500'
                                : usernameStatus === 'taken'
                                ? 'border-rose-300 focus:ring-rose-500/15 focus:border-rose-500'
                                : 'border-slate-200/80 focus:ring-[#125FE2]/20 focus:border-[#125FE2]'
                            }`}
                          />
                          <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                            {usernameStatus === 'checking' && (
                              <Loader2 size={14} className="animate-spin text-slate-400" />
                            )}
                            {usernameStatus === 'available' && (
                              <Check size={14} className="text-emerald-600" />
                            )}
                            {usernameStatus === 'taken' && (
                              <AlertCircle size={14} className="text-rose-500" />
                            )}
                          </div>
                        </div>

                        {/* Availability Status Message */}
                        {usernameStatus === 'checking' && (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1.5">
                            <Loader2 size={11} className="animate-spin text-[#125FE2]" />
                            <span>Checking database availability...</span>
                          </div>
                        )}
                        {usernameStatus === 'available' && (
                          <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 font-medium mt-1.5">
                            <Check size={11} className="text-emerald-600" />
                            <span>Username is available</span>
                          </div>
                        )}
                        {usernameStatus === 'taken' && (
                          <div className="flex items-center gap-1.5 text-[11px] text-rose-600 font-medium mt-1.5">
                            <AlertCircle size={11} className="text-rose-600" />
                            <span>Username is already taken. Pick a suggested alternative below.</span>
                          </div>
                        )}
                        {usernameStatus === 'invalid' && formData.username.length > 0 && (
                          <div className="flex items-center gap-1.5 text-[11px] text-amber-600 font-medium mt-1.5">
                            <AlertCircle size={11} className="text-amber-600" />
                            <span>Must be 4–25 characters (lowercase letters, numbers, underscores).</span>
                          </div>
                        )}
                        {usernameStatus === 'idle' && (
                          <span className="text-[11px] text-slate-400 mt-1 block">
                            4–25 characters: lowercase letters, numbers, and underscores only.
                          </span>
                        )}

                        {/* Suggestion Chips */}
                        {usernameSuggestions.length > 0 && (
                          <div className="mt-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
                            <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                              <Sparkles size={11} className="text-[#125FE2]" />
                              <span>Available suggestions:</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {usernameSuggestions.map((sug) => (
                                <button
                                  key={sug}
                                  type="button"
                                  onClick={() => handleSelectSuggestion(sug)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium border transition-colors ${
                                    formData.username === sug
                                      ? 'bg-[#125FE2]/10 border-[#125FE2]/40 text-[#125FE2]'
                                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-100/60'
                                  }`}
                                >
                                  @{sug}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Initial Password Mode
                        </label>
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleInputChange('passwordMode', 'GENERATE')
                            }
                            className={`h-10 px-3.5 text-xs rounded-xl border font-semibold text-left transition-all flex items-center justify-between ${
                              formData.passwordMode === 'GENERATE'
                                ? 'border-[#125FE2] bg-[#125FE2]/[0.05] text-[#125FE2] ring-1 ring-[#125FE2]/20'
                                : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span>Auto-generate password</span>
                            {formData.passwordMode === 'GENERATE' && (
                              <Check className="w-3.5 h-3.5 shrink-0 text-[#125FE2]" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleInputChange('passwordMode', 'TYPE')
                            }
                            className={`h-10 px-3.5 text-xs rounded-xl border font-semibold text-left transition-all flex items-center justify-between ${
                              formData.passwordMode === 'TYPE'
                                ? 'border-[#125FE2] bg-[#125FE2]/[0.05] text-[#125FE2] ring-1 ring-[#125FE2]/20'
                                : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span>Specify custom password</span>
                            {formData.passwordMode === 'TYPE' && (
                              <Check className="w-3.5 h-3.5 shrink-0 text-[#125FE2]" />
                            )}
                          </button>
                        </div>
                      </div>

                      {formData.passwordMode === 'TYPE' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Specified Password{' '}
                            <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <KeyRound
                              size={15}
                              className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              value={formData.password}
                              onChange={(e) =>
                                handleInputChange('password', e.target.value)
                              }
                              placeholder="Minimum 8 characters"
                              className="w-full h-10 pl-9 pr-10 text-xs font-mono bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                            >
                              {showPassword ? (
                                <EyeOff size={15} />
                              ) : (
                                <Eye size={15} />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Welcome Email Toggle Row */}
                      <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70 cursor-pointer select-none hover:border-slate-300/80 transition-colors">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-slate-800 block">
                            Send Welcome Email
                          </span>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            Automatically email temporary sign-in credentials to
                            the administrator
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={formData.sendWelcomeEmail}
                          onChange={(e) =>
                            handleInputChange(
                              'sendWelcomeEmail',
                              e.target.checked
                            )
                          }
                          className="w-4 h-4 rounded border-slate-300 text-[#125FE2] focus:ring-[#125FE2] shrink-0"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-3.5 border-t border-slate-200/80 bg-white flex items-center justify-between gap-3 shrink-0">
            {createdResult ? (
              <div className="w-full flex justify-end">
                <button
                  type="button"
                  onClick={handleFinish}
                  className="btn-primary h-9 px-5 text-xs rounded-xl"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={
                    activeTab === 'admin'
                      ? () => setActiveTab('organization')
                      : handleClose
                  }
                  disabled={isSubmitting}
                  className="btn-secondary h-9 px-4 text-xs rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {activeTab === 'admin' ? (
                    <>
                      <ArrowLeft size={14} />
                      <span>Back</span>
                    </>
                  ) : (
                    <span>Cancel</span>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  {activeTab === 'organization' ? (
                    <button
                      type="button"
                      onClick={handleNextTab}
                      className="btn-primary h-9 px-4 text-xs rounded-xl inline-flex items-center gap-1.5"
                    >
                      <span>Continue to Administrator</span>
                      <ArrowRight size={14} />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      form="create-tenant-form"
                      disabled={isSubmitting}
                      className="btn-primary h-9 px-5 text-xs rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
                    >
                      {isSubmitting && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>
                        {isSubmitting ? 'Creating...' : 'Create Tenant'}
                      </span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
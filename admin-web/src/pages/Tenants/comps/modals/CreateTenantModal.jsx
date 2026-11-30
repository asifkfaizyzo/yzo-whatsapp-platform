// admin-web/src/pages/Tenants/comps/modals/CreateTenantModal.jsx (do not remove this comment)
import React, { useState } from 'react';
import {
  Building2,
  User,
  Mail,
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
} from 'lucide-react';
import { createTenant } from '../../../../api/tenants';

export default function CreateTenantModal({ isOpen, onClose, onTenantCreated }) {
  const [formData, setFormData] = useState({
    tenantName: '',
    username: '',
    email: '',
    passwordMode: 'GENERATE',
    password: '',
    sendWelcomeEmail: true,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [createdResult, setCreatedResult] = useState(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errorMessage) setErrorMessage('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!formData.tenantName.trim()) {
      setErrorMessage('Workspace name is required.');
      return;
    }
    if (!formData.username.trim()) {
      setErrorMessage('Username is required.');
      return;
    }
    if (!/^[a-zA-Z0-9_.-]+$/.test(formData.username.trim())) {
      setErrorMessage('Username can only contain letters, numbers, underscores, dots, and hyphens.');
      return;
    }
    if (!formData.email.trim()) {
      setErrorMessage('Administrator email is required.');
      return;
    }
    if (formData.passwordMode === 'TYPE' && (!formData.password || formData.password.length < 8)) {
      setErrorMessage('Initial password must be at least 8 characters long.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        tenantName: formData.tenantName.trim(),
        username: formData.username.trim(),
        email: formData.email.trim().toLowerCase(),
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
      const msg = err.response?.data?.message || err.message || 'Failed to create tenant.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyPassword = () => {
    const pwd = createdResult?.credentials?.temporaryPassword;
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
    setFormData({
      tenantName: '',
      username: '',
      email: '',
      passwordMode: 'GENERATE',
      password: '',
      sendWelcomeEmail: true,
    });
    setCreatedResult(null);
    setErrorMessage('');
    setShowPassword(false);
    setCopied(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
      <div
        className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-[#E5E9F0] overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E9F0] bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#125FE2]/10 flex items-center justify-center text-[#125FE2]">
              {createdResult ? <ShieldCheck className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {createdResult ? 'Tenant Created' : 'Create Tenant'}
              </h2>
              <p className="text-xs text-slate-500">
                {createdResult
                  ? 'Provisioning complete. Save the generated credentials.'
                  : 'Provision a new workspace and administrator account.'}
              </p>
            </div>
          </div>
          <button
            onClick={createdResult ? handleFinish : handleClose}
            disabled={isSubmitting}
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {createdResult ? (
            /* Success & Credentials Display Step */
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-semibold text-emerald-900">Workspace provisioned successfully.</span>
                  <p className="text-emerald-700 mt-0.5">
                    {createdResult?.credentials?.welcomeEmailSent
                      ? 'Welcome email has been dispatched with login details.'
                      : 'Copy the temporary credentials below to share with the administrator.'}
                  </p>
                </div>
              </div>

              <div className="border border-[#E5E9F0] rounded-lg p-4 space-y-3 bg-[#F5F7FB]">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500">Tenant Workspace</span>
                  <span className="font-medium text-slate-900">{createdResult.tenant?.tenantName}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500">Admin Username</span>
                  <span className="font-mono text-slate-900">{createdResult.credentials?.username}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500">Admin Email</span>
                  <span className="font-medium text-slate-900">{createdResult.credentials?.email}</span>
                </div>

                <div className="pt-2 border-t border-[#E5E9F0]">
                  <span className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Temporary Initial Password
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 bg-white border border-[#E5E9F0] rounded-md px-3 py-2 font-mono text-sm text-slate-900 select-all overflow-x-auto">
                      {createdResult.credentials?.temporaryPassword || '(Password set by admin)'}
                    </div>
                    {createdResult.credentials?.temporaryPassword && (
                      <button
                        type="button"
                        onClick={handleCopyPassword}
                        className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#125FE2] bg-[#125FE2]/10 hover:bg-[#125FE2]/20 border border-[#125FE2]/30 rounded-md transition-colors shrink-0"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-amber-700 mt-1.5 leading-normal">
                    This password will not be shown in plain text again. The tenant will be prompted to set a permanent password upon first sign-in.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            /* Creation Form Step */
            <form id="create-tenant-form" onSubmit={handleSubmit} className="space-y-4">
              {errorMessage && (
                <div className="flex items-center gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tenant Workspace Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={formData.tenantName}
                    onChange={(e) => handleInputChange('tenantName', e.target.value)}
                    placeholder="Workspace or organization name"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Username <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={formData.username}
                      onChange={(e) => handleInputChange('username', e.target.value)}
                      placeholder="admin.user"
                      className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Alphanumeric, dots, dashes</span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Email <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => handleInputChange('email', e.target.value)}
                      placeholder="owner@domain.com"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleInputChange('passwordMode', 'GENERATE')}
                    className={`px-3 py-2 text-xs rounded-md border font-medium text-left transition-colors flex items-center justify-between ${
                      formData.passwordMode === 'GENERATE'
                        ? 'border-[#125FE2] bg-[#125FE2]/5 text-[#125FE2]'
                        : 'border-[#E5E9F0] text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>Auto-generate</span>
                    {formData.passwordMode === 'GENERATE' && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleInputChange('passwordMode', 'TYPE')}
                    className={`px-3 py-2 text-xs rounded-md border font-medium text-left transition-colors flex items-center justify-between ${
                      formData.passwordMode === 'TYPE'
                        ? 'border-[#125FE2] bg-[#125FE2]/5 text-[#125FE2]'
                        : 'border-[#E5E9F0] text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>Specify password</span>
                    {formData.passwordMode === 'TYPE' && <Check className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {formData.passwordMode === 'TYPE' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Initial Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={formData.password}
                      onChange={(e) => handleInputChange('password', e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full pl-9 pr-10 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formData.sendWelcomeEmail}
                    onChange={(e) => handleInputChange('sendWelcomeEmail', e.target.checked)}
                    className="w-4 h-4 rounded border-[#E5E9F0] text-[#125FE2] focus:ring-[#125FE2]"
                  />
                  <span className="text-xs text-slate-700 font-medium">
                    Send welcome email with access details
                  </span>
                </label>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E5E9F0] bg-[#F5F7FB] flex items-center justify-end gap-2.5">
          {createdResult ? (
            <button
              type="button"
              onClick={handleFinish}
              className="px-4 py-2 text-xs font-medium text-white bg-[#125FE2] hover:bg-[#1054C7] rounded-md transition-colors shadow-sm"
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-tenant-form"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#125FE2] hover:bg-[#1054C7] rounded-md transition-colors shadow-sm disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSubmitting ? 'Creating...' : 'Create Tenant'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
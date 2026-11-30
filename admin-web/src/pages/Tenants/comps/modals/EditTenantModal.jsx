// admin-web/src/pages/Tenants/comps/modals/EditTenantModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import {
  Building2,
  Globe,
  Phone,
  MapPin,
  Briefcase,
  Users,
  AlertCircle,
  X,
  Loader2,
  Lock,
} from 'lucide-react';
import { updateTenant } from '../../../../api/tenants';
import { COMPANY_SIZE_OPTIONS } from '../../tenant.constants';

export default function EditTenantModal({ isOpen, onClose, tenant, onTenantUpdated }) {
  const [formData, setFormData] = useState({
    tenantName: '',
    firstName: '',
    lastName: '',
    phone: '',
    address: '',
    websiteUrl: '',
    industry: '',
    companySize: '',
    country: '',
    useCase: '',
    timezone: '',
    logo: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (tenant) {
      setFormData({
        tenantName: tenant.tenantName || '',
        firstName: tenant.firstName || tenant.company?.firstName || '',
        lastName: tenant.lastName || tenant.company?.lastName || '',
        phone: tenant.phone || tenant.company?.phone || '',
        address: tenant.address || tenant.company?.address || '',
        websiteUrl: tenant.websiteUrl || tenant.company?.websiteUrl || '',
        industry: tenant.industry || tenant.company?.industry || '',
        companySize: tenant.companySize || tenant.company?.companySize || '',
        country: tenant.country || tenant.company?.country || '',
        useCase: tenant.useCase || tenant.company?.useCase || '',
        timezone: tenant.timezone || tenant.company?.timezone || '',
        logo: tenant.logo || tenant.company?.logo || '',
      });
      setErrorMessage('');
    }
  }, [tenant, isOpen]);

  if (!isOpen || !tenant) return null;

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errorMessage) setErrorMessage('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!formData.tenantName.trim()) {
      setErrorMessage('Tenant name is required.');
      return;
    }

    // Build payload matching updateTenantBodySchema
    const payload = {};
    if (formData.tenantName.trim()) payload.tenantName = formData.tenantName.trim();
    if (formData.firstName.trim()) payload.firstName = formData.firstName.trim();
    if (formData.lastName.trim()) payload.lastName = formData.lastName.trim();
    if (formData.phone.trim()) payload.phone = formData.phone.trim();
    if (formData.address.trim()) payload.address = formData.address.trim();
    if (formData.websiteUrl.trim()) payload.websiteUrl = formData.websiteUrl.trim();
    if (formData.industry.trim()) payload.industry = formData.industry.trim();
    if (formData.companySize.trim()) payload.companySize = formData.companySize.trim();
    if (formData.country.trim()) payload.country = formData.country.trim();
    if (formData.useCase.trim()) payload.useCase = formData.useCase.trim();
    if (formData.timezone.trim()) payload.timezone = formData.timezone.trim();
    if (formData.logo.trim()) payload.logo = formData.logo.trim();

    if (Object.keys(payload).length === 0) {
      setErrorMessage('At least one field must be provided for update.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await updateTenant(tenant.id, payload);
      const updated = response?.data?.tenant || response?.data || response;
      onTenantUpdated?.(updated);
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to update tenant profile.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
      <div
        className="w-full max-w-xl bg-white rounded-xl shadow-2xl border border-[#E5E9F0] overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E9F0] bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#125FE2]/10 flex items-center justify-center text-[#125FE2]">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Edit Tenant Profile
              </h2>
              <p className="text-xs text-slate-500">
                Update organization details for {tenant.tenantName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {errorMessage && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Immutable Account Identifiers Notice */}
          <div className="p-3 bg-[#F5F7FB] border border-[#E5E9F0] rounded-lg text-xs space-y-1">
            <div className="flex items-center gap-1.5 text-slate-500 font-medium">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Immutable Identity Fields</span>
            </div>
            <div className="grid grid-cols-2 gap-4 text-slate-700 pt-1">
              <div>
                <span className="text-slate-400 text-[11px] block">Username</span>
                <span className="font-mono text-slate-800">{tenant.username || tenant.owner?.username || '-'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-[11px] block">Primary Email</span>
                <span className="text-slate-800">{tenant.email || tenant.owner?.email || '-'}</span>
              </div>
            </div>
          </div>

          <form id="edit-tenant-form" onSubmit={handleSubmit} className="space-y-4">
            {/* Workspace & Website */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tenant Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.tenantName}
                  onChange={(e) => handleInputChange('tenantName', e.target.value)}
                  placeholder="Tenant name"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Website URL</label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="url"
                    value={formData.websiteUrl}
                    onChange={(e) => handleInputChange('websiteUrl', e.target.value)}
                    placeholder="https://example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                  />
                </div>
              </div>
            </div>

            {/* Names */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">First Name</label>
                <input
                  type="text"
                  value={formData.firstName}
                  onChange={(e) => handleInputChange('firstName', e.target.value)}
                  placeholder="First name"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Last Name</label>
                <input
                  type="text"
                  value={formData.lastName}
                  onChange={(e) => handleInputChange('lastName', e.target.value)}
                  placeholder="Last name"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                />
              </div>
            </div>

            {/* Phone & Address */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => handleInputChange('phone', e.target.value)}
                    placeholder="+1 555-0199"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => handleInputChange('address', e.target.value)}
                    placeholder="Street, City, Postal"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                  />
                </div>
              </div>
            </div>

            {/* Industry & Company Size */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
                <div className="relative">
                  <Briefcase className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={formData.industry}
                    onChange={(e) => handleInputChange('industry', e.target.value)}
                    placeholder="e.g. Telecommunications"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Company Size</label>
                <div className="relative">
                  <Users className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <select
                    value={formData.companySize}
                    onChange={(e) => handleInputChange('companySize', e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                  >
                    <option value="">Select size...</option>
                    {COMPANY_SIZE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Country & Timezone */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                <input
                  type="text"
                  value={formData.country}
                  onChange={(e) => handleInputChange('country', e.target.value)}
                  placeholder="e.g. United States"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Timezone</label>
                <input
                  type="text"
                  value={formData.timezone}
                  onChange={(e) => handleInputChange('timezone', e.target.value)}
                  placeholder="e.g. UTC, America/New_York"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#125FE2] focus:border-[#125FE2]"
                />
              </div>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E5E9F0] bg-[#F5F7FB] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-tenant-form"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#125FE2] hover:bg-[#1054C7] rounded-md transition-colors shadow-sm disabled:opacity-50"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isSubmitting ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
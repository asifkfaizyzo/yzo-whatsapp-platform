// admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { X, Check, AlertCircle, ShieldAlert, Sparkles, HelpCircle } from 'lucide-react';
import { planSchema } from '../../../validations/superAdmin.validation';
import {
  DEFAULT_PLAN_FORM_VALUES,
  PLAN_TYPES,
  PLAN_VISIBILITIES,
} from '../plans.constants';
import { EntitlementEditor } from './EntitlementEditor';

export const PlanFormModal = ({
  isOpen,
  onClose,
  onSave,
  editingPlan,
  registry,
  loading,
}) => {
  const [formData, setFormData] = useState(DEFAULT_PLAN_FORM_VALUES);
  const [errors, setErrors] = useState({});
  const [activeTab, setActiveTab] = useState('BASIC');

  const isEditing = Boolean(editingPlan);

  useEffect(() => {
    if (editingPlan) {
      setFormData({
        name: editingPlan.name || '',
        description: editingPlan.description || '',
        planType: editingPlan.planType || 'REGULAR',
        customTenantId: editingPlan.customTenantId || '',
        visibility: editingPlan.visibility || 'PUBLIC',
        sortOrder: editingPlan.sortOrder ?? 0,
        badgeText: editingPlan.badgeText || '',
        monthlyPrice: editingPlan.monthlyPrice ?? 0,
        quarterlyPrice: editingPlan.quarterlyPrice ?? null,
        annualPrice: editingPlan.annualPrice ?? null,
        originalPrice: editingPlan.originalPrice ?? null,
        offerValidUntil: editingPlan.offerValidUntil
          ? new Date(editingPlan.offerValidUntil).toISOString().slice(0, 16)
          : null,
        hasTrial: editingPlan.hasTrial ?? false,
        trialDays: editingPlan.trialDays ?? 14,
        entitlements: editingPlan.entitlements || {},
      });
    } else {
      setFormData(DEFAULT_PLAN_FORM_VALUES);
    }
    setErrors({});
    setActiveTab('BASIC');
  }, [editingPlan, isOpen]);

  if (!isOpen) return null;

  const handleInputChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };

      // Enforce cross-field business logic when planType changes
      if (field === 'planType') {
        if (value === 'CUSTOM') {
          next.visibility = 'ADMIN_ONLY';
          next.hasTrial = false;
        } else if (prev.planType === 'CUSTOM') {
          next.customTenantId = '';
          next.visibility = 'PUBLIC';
        }
      }
      return next;
    });

    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setErrors({});
      // Validate schema
      const validated = await planSchema.validate(formData, { abortEarly: false });
      await onSave(validated);
    } catch (err) {
      if (err.name === 'ValidationError') {
        const validationErrors = {};
        err.inner.forEach((error) => {
          if (error.path) validationErrors[error.path] = error.message;
        });
        setErrors(validationErrors);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/60 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              {isEditing ? `Edit Plan: ${editingPlan.name}` : 'Create Subscription Plan'}
            </h3>
            <p className="text-xs text-gray-500">
              Configure plan metadata, pricing cycles, and dynamic entitlements
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-gray-200 bg-white px-6 gap-6 text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('BASIC')}
            className={`py-3 border-b-2 transition-colors ${
              activeTab === 'BASIC'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            1. Basic & Pricing Settings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ENTITLEMENTS')}
            className={`py-3 border-b-2 transition-colors ${
              activeTab === 'ENTITLEMENTS'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            2. Entitlement Quotas & Features
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'BASIC' && (
            <div className="space-y-6">
              {/* Section 1: Classification */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Plan Type {isEditing && <span className="text-gray-400">(Immutable)</span>}
                  </label>
                  <select
                    disabled={isEditing}
                    value={formData.planType}
                    onChange={(e) => handleInputChange('planType', e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                  >
                    {Object.entries(PLAN_TYPES).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Visibility Mode
                  </label>
                  <select
                    disabled={formData.planType === 'CUSTOM'}
                    value={formData.visibility}
                    onChange={(e) => handleInputChange('visibility', e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                  >
                    {Object.entries(PLAN_VISIBILITIES).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Badge Text <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Most Popular"
                    value={formData.badgeText || ''}
                    onChange={(e) => handleInputChange('badgeText', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                  {errors.badgeText && (
                    <p className="text-[11px] text-red-500 mt-1">{errors.badgeText}</p>
                  )}
                </div>
              </div>

              {/* Custom Tenant ID field if CUSTOM plan */}
              {formData.planType === 'CUSTOM' && (
                <div className="p-4 bg-purple-50 border border-purple-200 rounded-xl">
                  <div className="flex items-center gap-2 text-purple-800 text-xs font-bold mb-2">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Custom Tenant Plan Mapping</span>
                  </div>
                  <input
                    type="text"
                    disabled={isEditing}
                    placeholder="Enter Tenant ID (e.g. tnt_123456)"
                    value={formData.customTenantId || ''}
                    onChange={(e) => handleInputChange('customTenantId', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-purple-300 rounded-lg focus:ring-2 focus:ring-purple-500 disabled:bg-purple-100/50"
                  />
                  {errors.customTenantId && (
                    <p className="text-[11px] text-red-600 mt-1">{errors.customTenantId}</p>
                  )}
                </div>
              )}

              {/* Section 2: Name & Description */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Plan Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Growth Plan"
                    value={formData.name}
                    onChange={(e) => handleInputChange('name', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                  {errors.name && (
                    <p className="text-[11px] text-red-500 mt-1">{errors.name}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.sortOrder}
                    onChange={(e) =>
                      handleInputChange('sortOrder', parseInt(e.target.value, 10) || 0)
                    }
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Description
                </label>
                <textarea
                  rows="2"
                  placeholder="Short description of who this plan is suitable for..."
                  value={formData.description || ''}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Section 3: Pricing Cycles */}
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-4">
                <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                  Pricing Cycles (INR ₹)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Monthly Price <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.monthlyPrice}
                      onChange={(e) =>
                        handleInputChange('monthlyPrice', parseFloat(e.target.value) || 0)
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                    {errors.monthlyPrice && (
                      <p className="text-[11px] text-red-500 mt-1">{errors.monthlyPrice}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Quarterly Price <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Leave empty if unoffered"
                      value={formData.quarterlyPrice ?? ''}
                      onChange={(e) =>
                        handleInputChange(
                          'quarterlyPrice',
                          e.target.value === '' ? null : parseFloat(e.target.value)
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Annual Price <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Leave empty if unoffered"
                      value={formData.annualPrice ?? ''}
                      onChange={(e) =>
                        handleInputChange(
                          'annualPrice',
                          e.target.value === '' ? null : parseFloat(e.target.value)
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-200 pt-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Original Strikethrough Price
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Must be > Monthly Price"
                      value={formData.originalPrice ?? ''}
                      onChange={(e) =>
                        handleInputChange(
                          'originalPrice',
                          e.target.value === '' ? null : parseFloat(e.target.value)
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                    {errors.originalPrice && (
                      <p className="text-[11px] text-red-500 mt-1">{errors.originalPrice}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Offer Valid Until
                    </label>
                    <input
                      type="datetime-local"
                      value={formData.offerValidUntil || ''}
                      onChange={(e) => handleInputChange('offerValidUntil', e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Trial Settings */}
              {formData.planType !== 'CUSTOM' && (
                <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.hasTrial}
                        onChange={(e) => handleInputChange('hasTrial', e.target.checked)}
                        className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                      />
                      <span className="text-xs font-bold text-gray-800">
                        Enable Free Trial Period
                      </span>
                    </label>
                  </div>

                  {formData.hasTrial && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-600">Duration:</span>
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={formData.trialDays}
                        onChange={(e) =>
                          handleInputChange('trialDays', parseInt(e.target.value, 10) || 14)
                        }
                        className="w-20 px-2 py-1 text-xs font-bold border border-blue-300 rounded-lg text-center"
                      />
                      <span className="text-xs text-gray-600">Days</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'ENTITLEMENTS' && (
            <EntitlementEditor
              entitlements={formData.entitlements}
              onChange={(updated) => handleInputChange('entitlements', updated)}
              registry={registry}
            />
          )}
        </form>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between shrink-0">
          <div className="text-xs text-gray-500">
            {activeTab === 'BASIC' ? 'Step 1 of 2' : 'Step 2 of 2'}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
            >
              Cancel
            </button>

            {activeTab === 'BASIC' ? (
              <button
                type="button"
                onClick={() => setActiveTab('ENTITLEMENTS')}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors"
              >
                Next: Config Entitlements &rarr;
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={loading}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{loading ? 'Saving Plan...' : isEditing ? 'Update Plan' : 'Create Plan'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
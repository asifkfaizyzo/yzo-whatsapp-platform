// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/TenantDetailsTab.jsx (do not remove this comment)
import React from "react";
import TenantOverviewTab from "./tabs/TenantOverviewTab";
import TenantTeamTab from "./tabs/TenantTeamTab";
import TenantSessionsTab from "./tabs/TenantSessionsTab";
import TenantIntegrationsTab from "./tabs/TenantIntegrationsTab";
import TenantCredentialsTab from "./tabs/TenantCredentialsTab";
import TenantActivityTab from "./tabs/TenantActivityTab";

const TenantDetailsTab = ({
  activeTab,
  tenantId,
  detail,
  subscription,
  loading,
  isEditingProfile = false,
  profileDraft = null,
  onProfileFieldChange = null,
  profileSaving = false,
  onRefresh,
  onTenantMutated,
  onTenantDeleted,
  onOpenSubscription,
  notify,
}) => {
  const handleTenantUpdated = (updatedData) => {
    onTenantMutated?.(updatedData);
    onRefresh?.();
  };

  return (
    <>
      {activeTab === "overview" && (
        <TenantOverviewTab
          tenantId={tenantId}
          tenant={detail}
          detail={detail}
          subscription={subscription}
          loading={loading}
          isEditingProfile={isEditingProfile}
          profileDraft={profileDraft}
          onProfileFieldChange={onProfileFieldChange}
          profileSaving={profileSaving}
          onRefresh={onRefresh}
          onTenantUpdated={handleTenantUpdated}
          onTenantMutated={onTenantMutated}
          onTenantDeleted={onTenantDeleted}
          onOpenSubscription={onOpenSubscription}
          notify={notify}
        />
      )}
      {activeTab === "team" && (
        <TenantTeamTab
          tenantId={tenantId}
          tenant={detail}
          detail={detail}
          onRefresh={onRefresh}
          onTenantUpdated={handleTenantUpdated}
          notify={notify}
        />
      )}
      {activeTab === "sessions" && (
        <TenantSessionsTab
          tenantId={tenantId}
          tenant={detail}
          detail={detail}
          notify={notify}
        />
      )}
      {activeTab === "integrations" && (
        <TenantIntegrationsTab
          tenantId={tenantId}
          tenant={detail}
          detail={detail}
          notify={notify}
        />
      )}
      {activeTab === "credentials" && (
        <TenantCredentialsTab
          tenantId={tenantId}
          tenant={detail}
          detail={detail}
          onRefresh={onRefresh}
          onTenantUpdated={handleTenantUpdated}
          notify={notify}
        />
      )}
      {activeTab === "activity" && (
        <TenantActivityTab
          tenantId={tenantId}
          tenant={detail}
          detail={detail}
          notify={notify}
        />
      )}
    </>
  );
};

export default TenantDetailsTab;

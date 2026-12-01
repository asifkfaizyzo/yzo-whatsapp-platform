// tenant-web/src/pages/dashboard/Settings.jsx (do not remove this comment)

import React, { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  Settings,
  User,
  Smartphone,
  Code,
  Key,
  Save,
  Copy,
  CheckCircle2,
  Tag,
  Plus,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  AlertTriangle,
  Unplug,
  FileText,
  Trash2,
  MessageSquare,
  Upload,
  X,
  Loader2,
  Lock,
  Image as ImageIcon,
  Activity,
  Zap,
  UserCheck,
  BarChart3,
  ShieldCheck,
  Sparkles,
  ShoppingBag,
  CreditCard,
  LayoutGrid,
  PhoneCall,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { FaFacebookMessenger, FaInstagram, FaWhatsapp } from "react-icons/fa";
import { getTags, createTag } from "../../api/tag";
import { useToast } from "../../context/ToastContext";
import {
  getAutoReopenConfig,
  updateAutoReopenConfig,
  getTenantProfile,
  updateTenantProfile,
  updateTenantPassword,
  getWhatsappConfig,
  updateWhatsappConfig,
  getWhatsappStatus,
  disconnectWhatsapp,
  setupWhatsappManual,
  uploadTenantLogo,
  deleteTenantLogo,
  getMetaChannelsStatus,
  connectMetaChannels,
  disconnectMetaChannels,
} from "../../api/tenant";
import { getUserProfile, requestUserPasswordChange, updateUserPassword, } from "../../api/user";
import WhatsAppConnect from "../../components/whatsapp/WhatsAppConnect";
import FacebookConnect from "../../components/facebook/FacebookConnect";
import QuickReplies from "./QuickReplies";
import Team from "./Team";
import PaymentGatewaySettings from "../../components/settings/PaymentGatewaySettings";
import IntegrationsStore from "../../components/settings/IntegrationsStore";
import CallSettings from "./CallSettings";

// 🆕 API base URL for logo display
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

// 🆕 DROPDOWN OPTIONS
const INDUSTRY_OPTIONS = [
  { value: "", label: "Select industry..." },
  { value: "ecommerce", label: "E-commerce & Retail" },
  { value: "healthcare", label: "Healthcare" },
  { value: "education", label: "Education" },
  { value: "finance", label: "Finance & Banking" },
  { value: "real_estate", label: "Real Estate" },
  { value: "travel", label: "Travel & Hospitality" },
  { value: "food", label: "Food & Beverage" },
  { value: "technology", label: "Technology & IT" },
  { value: "manufacturing", label: "Manufacturing" },
  { value: "consulting", label: "Consulting & Services" },
  { value: "media", label: "Media & Entertainment" },
  { value: "logistics", label: "Logistics & Transportation" },
  { value: "beauty", label: "Beauty & Wellness" },
  { value: "automotive", label: "Automotive" },
  { value: "nonprofit", label: "Non-Profit" },
  { value: "other", label: "Other" },
];

const COMPANY_SIZE_OPTIONS = [
  { value: "", label: "Select company size..." },
  { value: "1-10", label: "1-10 employees" },
  { value: "11-50", label: "11-50 employees" },
  { value: "51-200", label: "51-200 employees" },
  { value: "201-500", label: "201-500 employees" },
  { value: "501-1000", label: "501-1000 employees" },
  { value: "1000+", label: "1000+ employees" },
];

const COUNTRY_OPTIONS = [
  { value: "", label: "Select country..." },
  { value: "IN", label: "🇮🇳 India" },
  { value: "US", label: "🇺🇸 United States" },
  { value: "GB", label: "🇬🇧 United Kingdom" },
  { value: "AE", label: "🇦🇪 United Arab Emirates" },
  { value: "SG", label: "🇸🇬 Singapore" },
  { value: "AU", label: "🇦🇺 Australia" },
  { value: "CA", label: "🇨🇦 Canada" },
  { value: "DE", label: "🇩🇪 Germany" },
  { value: "FR", label: "🇫🇷 France" },
  { value: "JP", label: "🇯🇵 Japan" },
  { value: "BR", label: "🇧🇷 Brazil" },
  { value: "MX", label: "🇲🇽 Mexico" },
  { value: "ZA", label: "🇿🇦 South Africa" },
  { value: "SA", label: "🇸🇦 Saudi Arabia" },
  { value: "ID", label: "🇮🇩 Indonesia" },
  { value: "MY", label: "🇲🇾 Malaysia" },
  { value: "PH", label: "🇵🇭 Philippines" },
  { value: "TH", label: "🇹🇭 Thailand" },
  { value: "VN", label: "🇻🇳 Vietnam" },
  { value: "OTHER", label: "🌍 Other" },
];

export default function SettingsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get("tab");

    // 1. Messaging channels belong to "connectors"
    if (
      tab === "whatsapp" ||
      tab === "channels" ||
      tab === "facebook" ||
      tab === "instagram"
    ) {
      return "connectors";
    }

    // 2. Google Sheets moved to Integrations page (redirect handled in useEffect)
    if (tab === "sheets" || tab === "googlesheets" || tab === "google-sheets") {
      return "profile";
    }

    return tab || "profile";
  });

  const [selectedConnector, setSelectedConnector] = useState(() => {
    const tab = searchParams.get("tab");
    if (tab === "channels" || tab === "facebook") return "facebook";
    if (tab === "instagram") return "instagram";

    return "whatsapp";
  });

  useEffect(() => {
    const tab = searchParams.get("tab");

    if (tab === "whatsapp") {
      setActiveTab("connectors");
      setSelectedConnector("whatsapp");
    } else if (tab === "channels" || tab === "facebook") {
      setActiveTab("connectors");
      setSelectedConnector("facebook");
    } else if (tab === "instagram") {
      setActiveTab("connectors");
      setSelectedConnector("instagram");
    } else if (
      tab === "sheets" ||
      tab === "googlesheets" ||
      tab === "google-sheets"
    ) {
      // Google Sheets moved to Integrations — redirect old links
      navigate("/dashboard/integrations?app=google-sheets", { replace: true });
    } else if (tab === "connectors") {
      setActiveTab("connectors");
    } else if (tab === "payment" || tab === "integrations") {
      navigate("/dashboard/integrations", { replace: true });
    } else if (tab) {
      setActiveTab(tab);
    } else {
      setActiveTab("profile");
    }
  }, [searchParams]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (tabId === "profile") {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: tabId }, { replace: true });
    }
  };
  const [copiedKey, setCopiedKey] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [showVerifyToken, setShowVerifyToken] = useState(false);
  const [showAccessToken, setShowAccessToken] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [initialProfile, setInitialProfile] = useState(null);

  const [profile, setProfile] = useState({
    name: "Admin Member",
    companyName: "WhatsApp Tenant Corp",
    email: "tenant@company.com",
    phone: "",
    address: "",
    authProvider: "LOCAL",
    hasPassword: true,
    firstName: "",
    lastName: "",
    websiteUrl: "",
    industry: "",
    companySize: "",
    country: "",
    logo: "",
    timezone: "Asia/Kolkata",
    tenantName: "",
    tenantLogo: "",
  });

  const fetchTenantProfile = async () => {
    if (userRole !== "admin") return;
    const res = await getTenantProfile();

    if (res.success) {
      const loaded = {
        name: res.data.tenantName ?? "",
        companyName: res.data.tenantName ?? "",
        email: res.data.email ?? "",
        phone: res.data.phone ?? "",
        address: res.data.address ?? "",
        authProvider: res.data.authProvider ?? "LOCAL",
        hasPassword: res.data.hasPassword ?? true,
        firstName: res.data.firstName ?? "",
        lastName: res.data.lastName ?? "",
        websiteUrl: res.data.websiteUrl ?? "",
        industry: res.data.industry ?? "",
        companySize: res.data.companySize ?? "",
        country: res.data.country ?? "",
        logo: res.data.logo ?? "",
        timezone: res.data.timezone ?? "Asia/Kolkata",
      };
      setProfile((prev) => ({
        ...prev,
        ...loaded,
      }));
      setInitialProfile(loaded);
    }
  };

    // Fetch user profile (for AGENT role)
  const fetchUserProfile = async () => {
    if (userRole !== "agent") return;

    const res = await getUserProfile();

    if (res.success) {
      const loaded = {
        name: res.data.name || "",
        email: res.data.email || "",
        tenantName: res.data.tenant?.tenantName || "",
        tenantLogo: res.data.tenant?.logo || "",
        passwordChangeRequested: Boolean(res.data.passwordChangeRequested),
        passwordChangeRequestedAt: res.data.passwordChangeRequestedAt || null,
        passwordChangeApprovedAt: res.data.passwordChangeApprovedAt || null,
        passwordChangeApprovalExpiresAt:
          res.data.passwordChangeApprovalExpiresAt || null,
        canChangePassword: Boolean(res.data.canChangePassword),
      };
      setProfile((prev) => ({
        ...prev,
        ...loaded,
      }));
      setInitialProfile(loaded);
    }
  };

   // Request password change approval from tenant (for AGENT role)
    const [requestingPasswordChange, setRequestingPasswordChange] =
    useState(false);

  const handleRequestPasswordChange = async () => {
    if (userRole !== "agent") return;
    setRequestingPasswordChange(true);
    try {
      const res = await requestUserPasswordChange();
      if (res.success) {
        toast.success(
          res.message || "Password change request sent to your workspace admin"
        );
        await fetchUserProfile();
      } else {
        toast.error(res.message || "Failed to request password change");
      }
    } catch (error) {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setRequestingPasswordChange(false);
    }
  };

   useEffect(() => {
    if (activeTab === "profile" || activeTab === "security") {
      if (userRole === "admin") {
        fetchTenantProfile();
      } else if (userRole === "agent") {
        fetchUserProfile();
      }
    }
  }, [activeTab, userRole]);

  const [whatsapp, setWhatsapp] = useState({
    phoneId: "",
    wabaId: "",
    accessToken: "",
    catalogId: "",
  });

  const [savingCatalog, setSavingCatalog] = useState(false);

  const [whatsappStatus, setWhatsappStatus] = useState({
    isConnected: false,
    phoneNumberId: null,
    wabaId: null,
    health: null,
  });
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState(null);
  const [showConfirmDisconnect, setShowConfirmDisconnect] = useState(false);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [showFacebookConnectModal, setShowFacebookConnectModal] = useState(false);
  const [metaConnectTargetChannel, setMetaConnectTargetChannel] = useState("ALL");

  // Expandable Manual WhatsApp Setup in Connectors Tab
  const [isManualExpanded, setIsManualExpanded] = useState(false);
  const [manualPhoneId, setManualPhoneId] = useState("");
  const [manualWabaId, setManualWabaId] = useState("");
  const [manualAccessToken, setManualAccessToken] = useState("");
  const [showManualToken, setShowManualToken] = useState(false);
  const [savingManualConnect, setSavingManualConnect] = useState(false);
  const [manualConnectError, setManualConnectError] = useState(null);

  const handleManualConnectSubmit = async (e) => {
    e.preventDefault();
    if (!manualPhoneId?.trim()) {
      setManualConnectError("Please enter your Phone Number ID.");
      return;
    }
    if (!manualWabaId?.trim()) {
      setManualConnectError(
        "Please enter your WhatsApp Business Account (WABA) ID.",
      );
      return;
    }
    setSavingManualConnect(true);
    setManualConnectError(null);
    try {
      const res = await setupWhatsappManual({
        phoneNumberId: manualPhoneId.trim(),
        wabaId: manualWabaId.trim(),
        accessToken: manualAccessToken.trim() || undefined,
      });
      if (res.success) {
        toast.success("WhatsApp connected successfully!");
        setManualPhoneId("");
        setManualWabaId("");
        setManualAccessToken("");
        setIsManualExpanded(false);
        fetchWhatsappStatusData();
        fetchWhatsappConfig();
      } else {
        setManualConnectError(
          res.message || "Failed to setup WhatsApp with provided credentials.",
        );
      }
    } catch (err) {
      setManualConnectError(
        err.response?.data?.message ||
          "Verification failed. Check your IDs and Token.",
      );
    } finally {
      setSavingManualConnect(false);
    }
  };

  const [webhook, setWebhook] = useState({
    url: "https://api.sudoreply.com/webhooks/whatsapp",
    token: "yzo_verification_token_secure_2026",
    apiKey: "yzo_live_api_key_8x90a2b1cd34ef5678",
  });

  const [passwordState, setPasswordState] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordError, setPasswordError] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState("");
  const [showPasswordFields, setShowPasswordFields] = useState({
    current: false,
    new: false,
    confirm: false,
  });

  const [tags, setTags] = useState([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [tagError, setTagError] = useState("");
  const [newTag, setNewTag] = useState({
    name: "",
    priority: 3,
    description: "",
  });

  const [reopenConfig, setReopenConfig] = useState({
    enabled: true,
    reopenWindowHours: 72,
    maxReopenCount: 5,
    smartFilterEnabled: true,
    assignmentStrategy: "original_agent",
  });
  const [loadingReopen, setLoadingReopen] = useState(false);
  const [reopenError, setReopenError] = useState("");

  const fetchWhatsappConfig = async () => {
    if (userRole !== "admin") return;
    const res = await getWhatsappConfig();
    if (res.success && res.data) {
      setWhatsapp({
        phoneId: res.data.whatsappPhoneId || "",
        wabaId: res.data.whatsappWabaId || "",
        accessToken: res.data.whatsappAccessToken || "",
        catalogId: res.data.whatsappCatalogId || "",
      });
      setWebhook((prev) => ({
        ...prev,
        token: res.data.whatsappVerifyToken || prev.token,
      }));
    }
  };

  const handleCatalogSave = async (e) => {
    e.preventDefault();
    setSavingCatalog(true);
    const res = await updateWhatsappConfig({
      catalogId: whatsapp.catalogId?.trim() || null,
    });
    if (res.success) {
      toast.success("Meta Catalog ID saved successfully!");
    } else {
      toast.error(res.message || "Failed to update catalog ID");
    }
    setSavingCatalog(false);
  };

  const fetchWhatsappStatusData = async () => {
    if (userRole !== "admin") return;
    setLoadingStatus(true);
    const res = await getWhatsappStatus();
    if (res.success && res.data) {
      setWhatsappStatus({
        isConnected: !!res.data.isConnected,
        phoneNumberId: res.data.phoneNumberId || null,
        wabaId: res.data.wabaId || null,
        health: res.data.health || null,
      });
      if (res.data.phoneNumberId || res.data.wabaId) {
        setWhatsapp((prev) => ({
          ...prev,
          phoneId: res.data.phoneNumberId || prev.phoneId,
          wabaId: res.data.wabaId || prev.wabaId,
        }));
      }
    }
    setLoadingStatus(false);
  };

  const handleDisconnectWhatsApp = async () => {
    setDisconnecting(true);
    setDisconnectError(null);
    const res = await disconnectWhatsapp();
    if (res.success) {
      setWhatsappStatus({
        isConnected: false,
        phoneNumberId: null,
        wabaId: null,
      });
      setWhatsapp({
        phoneId: "",
        wabaId: "",
        accessToken: "",
      });
      setShowConfirmDisconnect(false);
      toast.success("WhatsApp disconnected successfully!");
    } else {
      setDisconnectError(res.message || "Failed to disconnect WhatsApp.");
    }
    setDisconnecting(false);
  };

  useEffect(() => {
    if (
      (activeTab === "connectors" ||
        activeTab === "whatsapp" ||
        activeTab === "channels") &&
      userRole === "admin"
    ) {
      fetchWhatsappConfig();
      fetchWhatsappStatusData();
      fetchMetaChannels();
    }
  }, [activeTab, userRole]);

  // ✅ Fetch WhatsApp status globally (needed for locking profile fields)
  useEffect(() => {
    if (userRole === "admin") {
      fetchWhatsappStatusData();
    }
  }, [userRole]);

  const fetchReopenConfig = async () => {
    setLoadingReopen(true);
    setReopenError("");
    const res = await getAutoReopenConfig();
    if (res.success) {
      setReopenConfig(res.data);
    } else {
      setReopenError(res.message);
    }
    setLoadingReopen(false);
  };

  const handleReopenSave = async (e) => {
    e.preventDefault();
    setReopenError("");
    const res = await updateAutoReopenConfig({
      enabled: reopenConfig.enabled,
      reopenWindowHours: parseInt(reopenConfig.reopenWindowHours, 10),
      maxReopenCount: parseInt(reopenConfig.maxReopenCount, 10),
      smartFilterEnabled: reopenConfig.smartFilterEnabled,
      assignmentStrategy: reopenConfig.assignmentStrategy,
    });
    if (res.success) {
      toast.success("Auto-reopen rules updated successfully!");
      setReopenConfig(res.data);
    } else {
      setReopenError(res.message);
    }
  };

  useEffect(() => {
    if (activeTab === "reopen" && userRole === "admin") {
      fetchReopenConfig();
    }
  }, [activeTab]);

  const fetchTags = async () => {
    setLoadingTags(true);
    setTagError("");
    const res = await getTags();
    if (res.success) {
      setTags(res.data || []);
    } else {
      setTagError(res.message);
    }
    setLoadingTags(false);
  };

  const handleCreateTag = async (e) => {
    e.preventDefault();
    setTagError("");
    if (!newTag.name.trim()) return;

    const res = await createTag({
      name: newTag.name.trim(),
      priority: parseInt(newTag.priority, 10),
      description: newTag.description.trim() || null,
    });

    if (res.success) {
      setNewTag({ name: "", priority: 3, description: "" });
      toast.success("Priority tag created!");
      fetchTags();
    } else {
      setTagError(res.message);
    }
  };

  useEffect(() => {
    if (activeTab === "tags" && userRole === "admin") {
      fetchTags();
    }
  }, [activeTab]);

  // ── Meta Channels (Facebook & Instagram) ──

  const [metaChannels, setMetaChannels] = useState({
    facebook: { connected: false, pageId: "", pageName: "", hasToken: false },
    instagram: { connected: false, accountId: "", username: "" },
  });

  const [metaLoading, setMetaLoading] = useState(false);
  const [metaSaving, setMetaSaving] = useState(false);
  const [showMetaToken, setShowMetaToken] = useState(false);
  const [metaForm, setMetaForm] = useState({
    facebookPageId: "",
    facebookPageName: "",
    facebookPageAccessToken: "",
    instagramAccountId: "",
    instagramUsername: "",
  });

  const fetchMetaChannels = async () => {
    setMetaLoading(true);
    try {
      const res = await getMetaChannelsStatus();
      if (res.success && res.data) {
        setMetaChannels(res.data);
        setMetaForm({
          facebookPageId: res.data.facebook?.pageId || "",
          facebookPageName: res.data.facebook?.pageName || "",
          facebookPageAccessToken: "",
          instagramAccountId: res.data.instagram?.accountId || "",
          instagramUsername: res.data.instagram?.username || "",
        });
      }
    } catch (err) {
      console.error("Fetch Meta channels error:", err);
    } finally {
      setMetaLoading(false);
    }
  };

  const handleSaveFacebook = async (e) => {
    e?.preventDefault?.();
    setMetaSaving(true);
    try {
      const payload = {
        facebookPageId: metaForm.facebookPageId,
        facebookPageName: metaForm.facebookPageName,
      };
      if (metaForm.facebookPageAccessToken) {
        payload.facebookPageAccessToken = metaForm.facebookPageAccessToken;
      }
      const res = await connectMetaChannels(payload);
      if (res.success) {
        toast.success("Facebook Messenger connector updated successfully!");
        fetchMetaChannels();
      } else {
        toast.error(res.message || "Failed to update Facebook Messenger");
      }
    } catch (err) {
      toast.error(err.message || "Failed to update Facebook Messenger");
    } finally {
      setMetaSaving(false);
    }
  };

  const handleSaveInstagram = async (e) => {
    e?.preventDefault?.();
    setMetaSaving(true);
    try {
      const payload = {
        instagramAccountId: metaForm.instagramAccountId,
        instagramUsername: metaForm.instagramUsername,
      };
      if (metaForm.facebookPageAccessToken) {
        payload.facebookPageAccessToken = metaForm.facebookPageAccessToken;
      }
      const res = await connectMetaChannels(payload);
      if (res.success) {
        toast.success("Instagram Direct connector updated successfully!");
        fetchMetaChannels();
      } else {
        toast.error(res.message || "Failed to update Instagram Direct");
      }
    } catch (err) {
      toast.error(err.message || "Failed to update Instagram Direct");
    } finally {
      setMetaSaving(false);
    }
  };

  const handleDisconnectMeta = async (channel) => {
    try {
      const res = await disconnectMetaChannels(channel);
      if (res.success) {
        const channelName =
          channel === "FACEBOOK"
            ? "Facebook Messenger"
            : channel === "INSTAGRAM"
              ? "Instagram Direct"
              : "Meta";
        toast.success(`${channelName} connector disconnected successfully`);
        fetchMetaChannels();
      } else {
        toast.error(res.message || "Failed to disconnect");
      }
    } catch (err) {
      toast.error(err.message || "Failed to disconnect");
    }
  };

  useEffect(() => {
    const stored = localStorage.getItem("user");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        setProfile((prev) => ({
          ...prev,
          name: parsed.name || parsed.tenantName || prev.name,
          companyName:
            parsed.companyName || parsed.tenantName || prev.companyName,
          email: parsed.email || prev.email,
        }));
        setUserRole(parsed.type === "TENANT" ? "admin" : "agent");
      } catch (e) {}
    }
  }, []);

  const isProfileChanged = () => {
    if (!initialProfile) return false;

    const nameChanged =
      !whatsappStatus.isConnected &&
      (profile.name || "").trim() !== (initialProfile.name || "").trim();
    const firstNameChanged =
      (profile.firstName || "").trim() !==
      (initialProfile.firstName || "").trim();
    const lastNameChanged =
      (profile.lastName || "").trim() !==
      (initialProfile.lastName || "").trim();
    const phoneChanged =
      (profile.phone || "").trim() !== (initialProfile.phone || "").trim();
    const addressChanged =
      (profile.address || "").trim() !== (initialProfile.address || "").trim();
    const websiteUrlChanged =
      (profile.websiteUrl || "").trim() !==
      (initialProfile.websiteUrl || "").trim();
    const industryChanged =
      (profile.industry || "") !== (initialProfile.industry || "");
    const companySizeChanged =
      (profile.companySize || "") !== (initialProfile.companySize || "");
    const countryChanged =
      (profile.country || "") !== (initialProfile.country || "");
    const timezoneChanged =
      (profile.timezone || "Asia/Kolkata") !==
      (initialProfile.timezone || "Asia/Kolkata");

    return (
      nameChanged ||
      firstNameChanged ||
      lastNameChanged ||
      phoneChanged ||
      addressChanged ||
      websiteUrlChanged ||
      industryChanged ||
      companySizeChanged ||
      countryChanged ||
      timezoneChanged
    );
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    if (userRole !== "admin") {
      toast.info("Agent profiles are managed by your administrator.");
      return;
    }

    if (!isProfileChanged()) {
      toast.info("No changes were made to the profile.");
      return;
    }

    setSavingProfile(true);

    try {
      const payload = {
        phone: profile.phone || "",
        address: profile.address || "",
        firstName: profile.firstName || "",
        lastName: profile.lastName || "",
        websiteUrl: profile.websiteUrl || "",
        industry: profile.industry || "",
        companySize: profile.companySize || "",
        country: profile.country || "",
        logo: profile.logo || "",
        timezone: profile.timezone || "Asia/Kolkata",
      };

      // Only allow tenantName update if WA is NOT connected
      if (!whatsappStatus.isConnected) {
        payload.tenantName = profile.name || "";
      }

      const res = await updateTenantProfile(payload);

      if (res.success) {
        toast.success("Profile configurations updated!");
        // Sync initialProfile to the newly saved values
        setInitialProfile((prev) => ({
          ...(prev || {}),
          ...payload,
          name: payload.tenantName || prev?.name || profile.name,
        }));

        const stored = localStorage.getItem("user");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            if (res.data?.tenantName) {
              parsed.tenantName = res.data.tenantName;
              parsed.name = res.data.tenantName;
            }
            if (res.data?.firstName) parsed.firstName = res.data.firstName;
            if (res.data?.lastName) parsed.lastName = res.data.lastName;
            localStorage.setItem("user", JSON.stringify(parsed));
          } catch (err) {}
        }
      } else {
        toast.error("Failed to update profile: " + res.message);
      }
    } catch (err) {
      toast.error(
        "Failed to update profile: " + (err.message || "Unknown error"),
      );
    } finally {
      setSavingProfile(false);
    }
  };

  // 🆕 ═══════════════════════════════════════════════════════
  // 🆕 LOGO UPLOAD HANDLERS
  // 🆕 ═══════════════════════════════════════════════════════
  const handleLogoUpload = async (e) => {
    const file = e.target.files[0];

    if (!file) {
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo must be under 2MB");
      e.target.value = "";
      return;
    }

    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      toast.error("Only JPG, PNG, or WEBP images are allowed");
      e.target.value = "";
      return;
    }

    setUploadingLogo(true);
    const formData = new FormData();
    formData.append("logo", file);

    try {
      const res = await uploadTenantLogo(formData);

      if (res.success) {
        setProfile({ ...profile, logo: res.data.logoUrl });
        setInitialProfile((prev) =>
          prev ? { ...prev, logo: res.data.logoUrl } : prev,
        );
        toast.success("Logo uploaded successfully!");
        // Notify TopNavBar to update logo instantly
        window.dispatchEvent(
          new CustomEvent("tenant_logo_updated", {
            detail: { logo: res.data.logoUrl },
          }),
        );
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      toast.error("Upload failed: " + err.message);
    }

    setUploadingLogo(false);
    e.target.value = "";
  };

  const handleLogoDelete = async () => {
    if (!window.confirm("Remove your company logo?")) return;

    const res = await deleteTenantLogo();
    if (res.success) {
      setProfile({ ...profile, logo: "" });
      setInitialProfile((prev) => (prev ? { ...prev, logo: "" } : prev));
      toast.success("Logo removed");

      // Notify TopNavBar to remove logo instantly
      window.dispatchEvent(
        new CustomEvent("tenant_logo_updated", {
          detail: { logo: null },
        }),
      );
    } else {
      toast.error(res.message);
    }
  };
  // 🆕 ═══════════════════════════════════════════════════════

    const handlePasswordSave = async (e) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordFeedback("");

    if (userRole === "agent" && !profile.canChangePassword) {
      setPasswordError(
        "Password change requires tenant approval. Please request approval first."
      );
      return;
    }

    if (passwordState.newPassword !== passwordState.confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    // 🆕 Use correct API based on role
    const passwordAPI =
      userRole === "agent" ? updateUserPassword : updateTenantPassword;

    const res = await passwordAPI({
      currentPassword:
        profile.hasPassword !== false ? passwordState.currentPassword : "",
      newPassword: passwordState.newPassword,
      confirmPassword: passwordState.confirmPassword,
    });

    if (res.success) {
      setPasswordFeedback("Password changed successfully!");
      setPasswordState({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      // Refresh profile
      if (userRole === "admin") {
        fetchTenantProfile();
      } else if (userRole === "agent") {
        setProfile((prev) => ({
          ...prev,
          passwordChangeRequested: false,
          passwordChangeRequestedAt: null,
          passwordChangeApprovedAt: null,
          passwordChangeApprovalExpiresAt: null,
          canChangePassword: false,
        }));
        fetchUserProfile();
      }
      setTimeout(() => setPasswordFeedback(""), 3500);
    } else {
      setPasswordError(res.message);
    }
  };

  const handleWhatsappSave = async (e) => {
    e.preventDefault();
    const res = await updateWhatsappConfig({
      phoneId: whatsapp.phoneId,
      wabaId: whatsapp.wabaId,
      accessToken: whatsapp.accessToken,
      verifyToken: webhook.token,
    });
    if (res.success) {
      toast.success("WhatsApp Cloud API details verified & synced!");
    } else {
      toast.error("Failed to save WhatsApp config: " + res.message);
    }
  };

  const handleWebhookSave = async (e) => {
    e.preventDefault();
    const res = await updateWhatsappConfig({
      phoneId: whatsapp.phoneId,
      wabaId: whatsapp.wabaId,
      accessToken: whatsapp.accessToken,
      verifyToken: webhook.token,
    });
    if (res.success) {
      toast.success("Webhook API triggers saved!");
    } else {
      toast.error("Failed to save Webhook config: " + res.message);
    }
  };

  const copyApiKey = () => {
    navigator.clipboard.writeText(webhook.apiKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Settings className="text-[#125EF2]" size={24} />
            <span>
              {userRole === "agent" ? "My Settings" : "Channel Settings"}
            </span>
          </h1>
          <p className="text-xs text-[color:var(--muted)] font-medium mt-1">
            {userRole === "agent"
              ? "Manage your personal profile and account security."
              : "Configure business profile, WhatsApp Cloud connection, and routing rules."}
          </p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-4 items-start">
        {/* Navigation Tabs */}
        <div className="card border border-slate-100 p-2 flex flex-row md:flex-col gap-1 overflow-x-auto shrink-0">
          {[
            {
              id: "profile",
              label:
                userRole === "agent"
                  ? "My Profile Settings"
                  : "Business Profile",
              icon: <User size={15} />,
              adminOnly: false,
            },
            {
              id: "team",
              label: "Team Management",
              icon: <UserCheck size={15} />,
              adminOnly: true,
            },
            {
              id: "quick-replies",
              label: "Quick Replies",
              icon: <Zap size={15} />,
              adminOnly: false,
            },
            {
              id: "tags",
              label: "Tags & Routing",
              icon: <Tag size={15} />,
              adminOnly: true,
            },
            {
              id: "reopen",
              label: "Auto-Reopen Rules",
              icon: <RefreshCw size={15} />,
              adminOnly: true,
            },
            {
              id: "calls",
              label: "WhatsApp Calling",
              icon: <PhoneCall size={15} />,
              adminOnly: true,
            },
            {
              id: "connectors",
              label: "Connectors",
              icon: <Smartphone size={15} />,
              adminOnly: true,
            },
          ]
            .filter((t) => !t.adminOnly || userRole === "admin")
            .map((tab) => (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition w-full whitespace-nowrap text-left ${
                  activeTab === tab.id
                    ? "bg-slate-100 text-slate-800"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
        </div>

        {/* Configurations Form Panel */}
        <div className="card border border-slate-100 p-6 md:col-span-3 bg-white">
          {/* Tab 1: Profile */}
          {activeTab === "profile" && (
            <>
              <form onSubmit={handleProfileSave} className="space-y-5">
                <h2 className="text-base font-bold text-slate-800 pb-3 border-b border-slate-50">
                  {userRole === "agent"
                    ? "My Profile Settings"
                    : "Business Profile Settings"}
                </h2>

                {/* 🆕 ─── LOGO SECTION ─── */}
                {userRole === "admin" ? (
                  /* ADMIN: Can upload/change/remove logo */
                  <div className="pb-5 border-b border-slate-50">
                    <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-3">
                      Company Logo
                    </h3>
                    <div className="flex items-center gap-4">
                      {/* Logo Preview */}
                      <div className="w-20 h-20 rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center bg-slate-50 overflow-hidden shrink-0 relative">
                        {uploadingLogo ? (
                          <Loader2
                            size={24}
                            className="text-[#125EF2] animate-spin"
                          />
                        ) : profile.logo ? (
                          <img
                            src={
                              profile.logo.startsWith("http")
                                ? profile.logo
                                : `${API_BASE}${profile.logo}`
                            }
                            alt="Logo"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImageIcon size={28} className="text-slate-300" />
                        )}
                      </div>

                      {/* Upload Controls */}
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <label className="text-xs px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-1.5 transition font-semibold">
                            <Upload size={13} />
                            <span>
                              {profile.logo ? "Change Logo" : "Upload Logo"}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/jpg,image/png,image/webp"
                              onChange={handleLogoUpload}
                              className="hidden"
                              disabled={uploadingLogo}
                            />
                          </label>

                          {profile.logo && (
                            <button
                              type="button"
                              onClick={handleLogoDelete}
                              className="text-xs px-3 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 transition flex items-center gap-1.5 font-semibold"
                              disabled={uploadingLogo}
                            >
                              <X size={13} />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 font-medium">
                          JPG, PNG or WEBP • Max 2MB
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* AGENT: Read-only tenant info */
                  <div className="pb-5 border-b border-slate-50">
                    <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                      <span>Organization</span>
                    </h3>
                    <div className="flex items-center gap-4 p-4 bg-slate-50/50 rounded-2xl border border-slate-100">
                      {/* Tenant Logo (Read-only) */}
                      <div className="w-16 h-16 rounded-2xl border border-slate-200 flex items-center justify-center bg-white overflow-hidden shrink-0">
                        {profile.tenantLogo ? (
                          <img
                            src={
                              profile.tenantLogo.startsWith("http")
                                ? profile.tenantLogo
                                : `${API_BASE}${profile.tenantLogo}`
                            }
                            alt="Company Logo"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.target.style.display = "none";
                            }}
                          />
                        ) : (
                          <ImageIcon size={24} className="text-slate-300" />
                        )}
                      </div>

                      {/* Tenant Name */}
                      <div className="flex-1">
                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                          Company
                        </p>
                        <p className="text-base font-bold text-slate-800 mt-0.5">
                          {profile.tenantName || "Loading..."}
                        </p>
                        <p className="text-[10px] text-slate-400 font-medium mt-1">
                          🔒 Managed by your admin
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── SECTION 1: Owner Information (Admin Only) ─── */}
                {userRole === "admin" && (
                  <div className="space-y-4">
                    <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                      Owner Information
                    </h3>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="label text-xs">First Name</label>
                        <input
                          type="text"
                          value={profile.firstName}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              firstName: e.target.value,
                            })
                          }
                          className="input text-xs"
                          placeholder="First Name"
                        />
                      </div>
                      <div>
                        <label className="label text-xs">Last Name</label>
                        <input
                          type="text"
                          value={profile.lastName}
                          onChange={(e) =>
                            setProfile({ ...profile, lastName: e.target.value })
                          }
                          className="input text-xs"
                          placeholder="Last Name"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── SECTION 2: Company Details ─── */}
                <div className="space-y-4 pt-4 border-t border-slate-50">
                  <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                    Company Details
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="label text-xs flex items-center gap-1.5">
                        <span>Full Name *</span>
                        {userRole === "admin" && whatsappStatus.isConnected && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400"
                            title="Company name is synced with your WhatsApp Business Account and cannot be changed here."
                          >
                            <Lock size={10} />
                            <span>Locked</span>
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={profile.name}
                        onChange={(e) =>
                          setProfile({ ...profile, name: e.target.value })
                        }
                        className={`input text-xs ${
                          userRole === "admin" && whatsappStatus.isConnected
                            ? "bg-slate-50 cursor-not-allowed text-slate-500"
                            : ""
                        }`}
                        required
                        disabled={
                          userRole !== "admin" ||
                          (userRole === "admin" && whatsappStatus.isConnected)
                        }
                        title={
                          whatsappStatus.isConnected
                            ? "Company name is managed by your WhatsApp Business Account."
                            : ""
                        }
                      />
                      {userRole === "admin" && whatsappStatus.isConnected && (
                        <p className="text-[10px] text-slate-400 mt-1 font-medium">
                          🔒 Managed by your connected WhatsApp Business
                          Account.
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="label text-xs flex items-center gap-1.5">
                        <span>Email Address *</span>
                        {userRole === "admin" && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400"
                            title="Email is your login identity and cannot be changed here. Contact support to update."
                          >
                            <Lock size={10} />
                            <span>Locked</span>
                          </span>
                        )}
                      </label>
                      <input
                        type="email"
                        value={profile.email ?? ""}
                        className="input text-xs bg-slate-50 cursor-not-allowed text-slate-500"
                        disabled
                        title="Email is your login identity and cannot be changed here. Contact support to update."
                      />
                      {userRole === "admin" && (
                        <p className="text-[10px] text-slate-400 mt-1 font-medium">
                          🔒 Your login email cannot be changed. Contact support
                          for assistance.
                        </p>
                      )}
                    </div>
                  </div>

                  {userRole === "admin" && (
                    <>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="label text-xs">Phone Number</label>
                          <input
                            type="text"
                            value={profile.phone}
                            onChange={(e) =>
                              setProfile({ ...profile, phone: e.target.value })
                            }
                            className="input text-xs"
                            placeholder="e.g. +919876543210"
                          />
                        </div>
                        <div>
                          <label className="label text-xs">Website URL</label>
                          <input
                            type="url"
                            value={profile.websiteUrl}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                websiteUrl: e.target.value,
                              })
                            }
                            className="input text-xs"
                            placeholder="e.g. https://acme.com"
                          />
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="label text-xs">Industry</label>
                          <select
                            value={profile.industry}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                industry: e.target.value,
                              })
                            }
                            className="input text-xs bg-white font-medium"
                          >
                            {INDUSTRY_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="label text-xs">Company Size</label>
                          <select
                            value={profile.companySize}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                companySize: e.target.value,
                              })
                            }
                            className="input text-xs bg-white font-medium"
                          >
                            {COMPANY_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* ─── SECTION 3: Location ─── */}
                {userRole === "admin" && (
                  <div className="space-y-4 pt-4 border-t border-slate-50">
                    <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                      Location
                    </h3>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="label text-xs">Country</label>
                        <select
                          value={profile.country}
                          onChange={(e) =>
                            setProfile({ ...profile, country: e.target.value })
                          }
                          className="input text-xs bg-white font-medium"
                        >
                          {COUNTRY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="label text-xs">Timezone</label>
                        <select
                          value={profile.timezone}
                          onChange={(e) =>
                            setProfile({ ...profile, timezone: e.target.value })
                          }
                          className="input text-xs bg-white font-medium"
                        >
                          <option value="Asia/Kolkata">
                            🇮🇳 Asia/Kolkata (IST) UTC+5:30
                          </option>
                          <option value="America/New_York">
                            🇺🇸 America/New_York (EST) UTC-5
                          </option>
                          <option value="America/Los_Angeles">
                            🇺🇸 America/Los_Angeles (PST) UTC-8
                          </option>
                          <option value="Europe/London">
                            🇬🇧 Europe/London (GMT) UTC+0
                          </option>
                          <option value="Europe/Berlin">
                            🇩🇪 Europe/Berlin (CET) UTC+1
                          </option>
                          <option value="Asia/Dubai">
                            🇦🇪 Asia/Dubai (GST) UTC+4
                          </option>
                          <option value="Asia/Singapore">
                            🇸🇬 Asia/Singapore (SGT) UTC+8
                          </option>
                          <option value="Asia/Tokyo">
                            🇯🇵 Asia/Tokyo (JST) UTC+9
                          </option>
                          <option value="Australia/Sydney">
                            🇦🇺 Australia/Sydney (AEDT) UTC+11
                          </option>
                          <option value="UTC">
                            🌍 UTC (Coordinated Universal Time)
                          </option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="label text-xs">Company Address</label>
                      <input
                        type="text"
                        className="input text-xs"
                        value={profile.address}
                        onChange={(e) =>
                          setProfile({ ...profile, address: e.target.value })
                        }
                        placeholder="e.g. 123 Business Road, City"
                      />
                    </div>
                  </div>
                )}

                {/* Save Button (only for admin) */}
                {userRole === "admin" && (
                  <div className="pt-4 flex items-center justify-end border-t border-slate-50">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="btn-primary py-2 px-4 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {savingProfile ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Save size={14} />
                      )}
                      <span>
                        {savingProfile ? "Saving..." : "Save Profile"}
                      </span>
                    </button>
                  </div>
                )}

                {/* 🆕 Info banner for agents */}
                {userRole === "agent" && (
                  <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl flex items-start gap-3">
                    <AlertCircle
                      size={16}
                      className="text-blue-600 shrink-0 mt-0.5"
                    />
                    <div>
                      <p className="text-xs font-bold text-blue-900">
                        Need to update your profile?
                      </p>
                      <p className="text-[11px] text-blue-700 mt-1 leading-relaxed">
                        Your name and email are managed by your workspace admin.
                        Please contact them to make changes. You can change your
                        password in the Security tab.
                      </p>
                    </div>
                  </div>
                )}
              </form>
              {/* Password Section - Available for BOTH admin and agent */}
              {userRole === "agent" && !profile.canChangePassword ? (
                <div className="space-y-4 mt-8 pt-8 border-t border-slate-100">
                  <h2 className="text-base font-bold text-slate-800 pb-3 border-b border-slate-50 flex items-center gap-2">
                    <Key className="text-[#125EF2]" size={18} />
                    <span>Change Password</span>
                  </h2>

                  {passwordFeedback && (
                    <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-xs font-semibold">
                      {passwordFeedback}
                    </div>
                  )}

                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
                    {profile.passwordChangeRequested ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                            Approval Pending
                          </span>
                          {profile.passwordChangeRequestedAt && (
                            <span className="text-[11px] text-slate-500 font-medium">
                              Requested{" "}
                              {new Date(
                                profile.passwordChangeRequestedAt
                              ).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Your password change request has been sent to your
                          workspace admin. Once approved, the password form will
                          unlock here for 24 hours so you can set your new
                          password.
                        </p>
                        <button
                          type="button"
                          onClick={fetchUserProfile}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition"
                        >
                          <RefreshCw size={13} />
                          <span>Refresh Status</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <h4 className="text-xs font-bold text-slate-800">
                            Admin Approval Required
                          </h4>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            To change your password, send an approval request to
                            your workspace admin. Once approved, this form will
                            unlock so you can enter your new password yourself.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleRequestPasswordChange}
                          disabled={requestingPasswordChange}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#125EF2] hover:bg-[#0f4fcb] disabled:opacity-50 transition shadow-sm"
                        >
                          <Key size={14} />
                          <span>
                            {requestingPasswordChange
                              ? "Sending Request..."
                              : "Request Password Change"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
              <form
                onSubmit={handlePasswordSave}
                className="space-y-4 mt-8 pt-8 border-t border-slate-100"
              >
                <h2 className="text-base font-bold text-slate-800 pb-3 border-b border-slate-50 flex items-center gap-2">
                  <Key className="text-[#125EF2]" size={18} />
                  <span>Change Password</span>
                </h2>

                {userRole === "agent" && profile.canChangePassword && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-800 flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold">
                      Approved by admin — you can now set your new password
                      below.
                    </span>
                    {profile.passwordChangeApprovalExpiresAt && (
                      <span className="text-[11px] text-emerald-700 font-medium">
                        Valid until{" "}
                        {new Date(
                          profile.passwordChangeApprovalExpiresAt
                        ).toLocaleString()}
                      </span>
                    )}
                  </div>
                )}

                {/* Only show for admin with Google auth */}
                {userRole === "admin" &&
                  profile.authProvider === "GOOGLE" &&
                  !profile.hasPassword && (
                    <div className="p-3.5 bg-blue-50 border border-blue-100 rounded-xl text-blue-800 text-xs font-medium">
                      This account is signed up with Google. Setting a password
                      will allow you to log in with either Google or your email
                      and password.
                    </div>
                  )}

                {passwordFeedback && (
                  <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-xs font-semibold">
                    {passwordFeedback}
                  </div>
                )}

                {passwordError && (
                  <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-800 text-xs font-semibold flex items-center gap-1.5">
                    <AlertCircle size={14} className="text-rose-500 shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Current password (always required for agents, conditional for admin) */}
                  {(userRole === "agent" || profile.hasPassword) && (
                    <div className="sm:col-span-2">
                      <label className="label text-xs">Current Password</label>
                      <div className="relative">
                        <input
                          type={
                            showPasswordFields.current ? "text" : "password"
                          }
                          value={passwordState.currentPassword}
                          onChange={(e) =>
                            setPasswordState({
                              ...passwordState,
                              currentPassword: e.target.value,
                            })
                          }
                          className="input text-xs pr-10"
                          required
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowPasswordFields({
                              ...showPasswordFields,
                              current: !showPasswordFields.current,
                            })
                          }
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                        >
                          {showPasswordFields.current ? (
                            <EyeOff size={16} />
                          ) : (
                            <Eye size={16} />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="label text-xs">New Password</label>
                    <div className="relative">
                      <input
                        type={showPasswordFields.new ? "text" : "password"}
                        value={passwordState.newPassword}
                        onChange={(e) =>
                          setPasswordState({
                            ...passwordState,
                            newPassword: e.target.value,
                          })
                        }
                        className="input text-xs pr-10"
                        required
                        placeholder="At least 8 chars, 1 uppercase, 1 num, 1 special"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowPasswordFields({
                            ...showPasswordFields,
                            new: !showPasswordFields.new,
                          })
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                      >
                        {showPasswordFields.new ? (
                          <EyeOff size={16} />
                        ) : (
                          <Eye size={16} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="label text-xs">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPasswordFields.confirm ? "text" : "password"}
                        value={passwordState.confirmPassword}
                        onChange={(e) =>
                          setPasswordState({
                            ...passwordState,
                            confirmPassword: e.target.value,
                          })
                        }
                        className="input text-xs pr-10"
                        required
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowPasswordFields({
                            ...showPasswordFields,
                            confirm: !showPasswordFields.confirm,
                          })
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                      >
                        {showPasswordFields.confirm ? (
                          <EyeOff size={16} />
                        ) : (
                          <Eye size={16} />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                 <div className="pt-4 flex items-center justify-end">
                  <button
                    type="submit"
                    className="btn-primary py-2 px-4 text-xs font-bold flex items-center gap-1.5 bg-[#125EF2] text-white rounded-xl hover:bg-[#0f4fcb] transition"
                  >
                    <Save size={14} />
                    <span>
                      {userRole === "admin" && !profile.hasPassword
                        ? "Set Password"
                        : "Update Password"}
                    </span>
                  </button>
                </div>
              </form>
              )}
            </>
          )}
          {/* Quick Replies Tab */}
          {(activeTab === "quick-replies" || activeTab === "quickreplies") && (
            <QuickReplies embedded={true} />
          )}

          {/* Team Management Tab */}
          {activeTab === "team" && <Team />}

          {/* Unified Channel Connectors Tab (WhatsApp, Facebook Messenger, Instagram Direct) */}
          {(activeTab === "connectors" ||
            activeTab === "whatsapp" ||
            activeTab === "channels") && (
            <div className="space-y-6">
              {/* Omnichannel Connectors Overview Banner */}
              <div className="card p-6 bg-gradient-to-r from-emerald-50/40 via-blue-50/30 to-pink-50/40 border border-slate-100 rounded-3xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex -space-x-2">
                      <span className="w-10 h-10 rounded-2xl bg-[#25D366] text-white flex items-center justify-center text-lg shadow-sm ring-2 ring-white">
                        <FaWhatsapp />
                      </span>
                      <span className="w-10 h-10 rounded-2xl bg-[#0084FF] text-white flex items-center justify-center text-lg shadow-sm ring-2 ring-white">
                        <FaFacebookMessenger />
                      </span>
                      <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#FD1D1D] via-[#E1306C] to-[#833AB4] text-white flex items-center justify-center text-lg shadow-sm ring-2 ring-white">
                        <FaInstagram />
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-slate-900">
                          Omnichannel Connectors
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-slate-200 shadow-2xs">
                          {
                            [
                              whatsappStatus.isConnected,
                              metaChannels.facebook.connected,
                              metaChannels.instagram.connected,
                            ].filter(Boolean).length
                          }{" "}
                          of 3 Active
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Manage your compatible messaging channel connectors in
                        one place. Click any channel below to view its live
                        status and configure its connector.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        fetchWhatsappStatusData();
                        fetchWhatsappConfig();
                        fetchMetaChannels();
                      }}
                      className="btn-secondary py-1.5 px-3 text-xs flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs border border-slate-200 rounded-xl"
                      title="Refresh all channel connection statuses"
                    >
                      <RefreshCw
                        size={13}
                        className={
                          loadingStatus || metaLoading
                            ? "animate-spin text-[#125EF2]"
                            : ""
                        }
                      />
                      <span>Refresh All</span>
                    </button>
                  </div>
                </div>

                {/* 4 Interactive Channel Selector Cards (2x2 Grid) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mt-6">
                  {/* WhatsApp Card */}
                  <div
                    onClick={() => setSelectedConnector("whatsapp")}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer select-none flex items-center justify-between ${
                      selectedConnector === "whatsapp"
                        ? "bg-white border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm"
                        : "bg-white/80 border-slate-200 hover:border-emerald-300 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${
                          selectedConnector === "whatsapp"
                            ? "bg-[#25D366] text-white shadow-xs"
                            : "bg-emerald-50 text-[#25D366]"
                        }`}
                      >
                        <FaWhatsapp />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-850 truncate">
                          WhatsApp
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {whatsappStatus.isConnected
                            ? whatsappStatus.health?.verifiedName ||
                              whatsappStatus.health?.displayPhoneNumber ||
                              "Cloud API Active"
                            : "Not connected"}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        whatsappStatus.isConnected
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          whatsappStatus.isConnected
                            ? "bg-emerald-500 animate-pulse"
                            : "bg-slate-400"
                        }`}
                      />
                      {whatsappStatus.isConnected ? "Active" : "Offline"}
                    </span>
                  </div>

                  {/* Facebook Messenger Card */}
                  <div
                    onClick={() => setSelectedConnector("facebook")}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer select-none flex items-center justify-between ${
                      selectedConnector === "facebook"
                        ? "bg-white border-[#0084FF] ring-2 ring-[#0084FF]/20 shadow-sm"
                        : "bg-white/80 border-slate-200 hover:border-blue-300 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${
                          selectedConnector === "facebook"
                            ? "bg-[#0084FF] text-white shadow-xs"
                            : "bg-blue-50 text-[#0084FF]"
                        }`}
                      >
                        <FaFacebookMessenger />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-850 truncate">
                          Messenger
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {metaChannels.facebook.pageName ||
                            (metaChannels.facebook.connected
                              ? "Page Connected"
                              : "Not connected")}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        metaChannels.facebook.connected
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          metaChannels.facebook.connected
                            ? "bg-emerald-500 animate-pulse"
                            : "bg-slate-400"
                        }`}
                      />
                      {metaChannels.facebook.connected ? "Active" : "Offline"}
                    </span>
                  </div>

                  {/* Instagram Direct Card */}
                  <div
                    onClick={() => setSelectedConnector("instagram")}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer select-none flex items-center justify-between ${
                      selectedConnector === "instagram"
                        ? "bg-white border-[#E1306C] ring-2 ring-[#E1306C]/20 shadow-sm"
                        : "bg-white/80 border-slate-200 hover:border-pink-300 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${
                          selectedConnector === "instagram"
                            ? "bg-gradient-to-tr from-[#FD1D1D] via-[#E1306C] to-[#833AB4] text-white shadow-xs"
                            : "bg-pink-50 text-[#E1306C]"
                        }`}
                      >
                        <FaInstagram />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-850 truncate">
                          Instagram
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {metaChannels.instagram.username
                            ? `@${metaChannels.instagram.username}`
                            : metaChannels.instagram.connected
                              ? "Connected"
                              : "Not connected"}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        metaChannels.instagram.connected
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          metaChannels.instagram.connected
                            ? "bg-emerald-500 animate-pulse"
                            : "bg-slate-400"
                        }`}
                      />
                      {metaChannels.instagram.connected ? "Active" : "Offline"}
                    </span>
                  </div>
                </div>
              </div>

              {/* ═══════════════════════════════════════════════════════════
                  SUB-CONNECTOR 1: WHATSAPP
                  ═══════════════════════════════════════════════════════════ */}
              {selectedConnector === "whatsapp" && (
                <div className="space-y-6">
                  {loadingStatus ? (
                    <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl flex items-center gap-3 text-xs text-slate-400">
                      <RefreshCw
                        size={14}
                        className="animate-spin text-[#125EF2]"
                      />
                      <span>Checking WhatsApp connection status...</span>
                    </div>
                  ) : whatsappStatus.isConnected ? (
                    <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm space-y-6">
                      {/* Header info & actions */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                        <div className="flex items-center gap-3.5">
                          <div className="w-12 h-12 bg-emerald-500 text-white rounded-2xl flex items-center justify-center shadow-md shadow-emerald-500/20">
                            <CheckCircle2 size={24} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-base font-bold text-slate-900">
                                {whatsappStatus.health?.verifiedName ||
                                  "WhatsApp Business Account"}
                              </h3>
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200/60">
                                CONNECTED & ACTIVE
                              </span>
                              {whatsappStatus.health?.isMock && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200/60">
                                  MOCK MODE
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 font-medium mt-0.5">
                              {whatsappStatus.health?.displayPhoneNumber ||
                                "Meta Cloud API Connected"}{" "}
                              · Verified by Meta
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={fetchWhatsappStatusData}
                            className="btn-secondary py-1.5 px-3 text-xs flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700"
                            title="Refresh live Meta health & limits"
                          >
                            <RefreshCw
                              size={13}
                              className={
                                loadingStatus
                                  ? "animate-spin text-[#125EF2]"
                                  : ""
                              }
                            />
                            <span>Refresh</span>
                          </button>
                        </div>
                      </div>

                      {/* 4-Card Metrics Grid */}
                      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {/* 1. Quality Rating */}
                        <div className="bg-slate-50/80 border border-slate-200/60 rounded-2xl p-4 flex flex-col justify-between">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                              Phone Quality
                            </span>
                            <Activity size={15} className="text-slate-400" />
                          </div>
                          <div className="mt-3">
                            {whatsappStatus.health?.qualityRating ===
                            "GREEN" ? (
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                <span className="text-sm font-extrabold text-emerald-700">
                                  High Quality (GREEN)
                                </span>
                              </div>
                            ) : whatsappStatus.health?.qualityRating ===
                              "YELLOW" ? (
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                                <span className="text-sm font-extrabold text-amber-700">
                                  Medium Quality (YELLOW)
                                </span>
                              </div>
                            ) : whatsappStatus.health?.qualityRating ===
                              "RED" ? (
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                                <span className="text-sm font-extrabold text-rose-700">
                                  Low Quality (RED)
                                </span>
                              </div>
                            ) : (
                              <span className="text-sm font-bold text-slate-700">
                                Good
                              </span>
                            )}
                            <p className="text-[10px] text-slate-400 font-medium mt-1">
                              Calculated by Meta from customer feedback
                            </p>
                          </div>
                        </div>

                        {/* 2. Daily Messaging Tier */}
                        <div className="bg-slate-50/80 border border-slate-200/60 rounded-2xl p-4 flex flex-col justify-between">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                              Daily Messaging Limit
                            </span>
                            <Zap size={15} className="text-slate-400" />
                          </div>
                          <div className="mt-3">
                            <div className="text-sm font-extrabold text-slate-900">
                              {whatsappStatus.health?.tierName ||
                                "Tier 1K (1,000 / 24 hrs)"}
                            </div>
                            <p className="text-[10px] text-slate-400 font-medium mt-1">
                              Unique recipients per rolling 24h
                            </p>
                          </div>
                        </div>

                        {/* 3. 24h Broadcast Usage */}
                        <div className="bg-slate-50/80 border border-slate-200/60 rounded-2xl p-4 flex flex-col justify-between">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                              24h Broadcasts Sent
                            </span>
                            <BarChart3 size={15} className="text-slate-400" />
                          </div>
                          <div className="mt-3">
                            <div className="text-sm font-extrabold text-slate-900 flex items-baseline justify-between">
                              <span>
                                {whatsappStatus.health?.sentLast24h || 0}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-400">
                                Limit:{" "}
                                {whatsappStatus.health?.messagingLimitNumber ||
                                  1000}
                              </span>
                            </div>
                            <div className="w-full bg-slate-200 rounded-full h-1.5 mt-2 overflow-hidden">
                              <div
                                className="bg-[#125EF2] h-1.5 rounded-full transition-all"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.round(
                                      ((whatsappStatus.health?.sentLast24h ||
                                        0) /
                                        (whatsappStatus.health
                                          ?.messagingLimitNumber || 1000)) *
                                        100,
                                    ),
                                  )}%`,
                                }}
                              />
                            </div>
                            <p className="text-[10px] text-slate-400 font-medium mt-1">
                              {whatsappStatus.health?.remaining24h ?? 1000}{" "}
                              remaining today
                            </p>
                          </div>
                        </div>

                        {/* 4. Verification & IDs */}
                        <div className="bg-slate-50/80 border border-slate-200/60 rounded-2xl p-4 flex flex-col justify-between">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                              Meta Verification
                            </span>
                            <ShieldCheck size={15} className="text-slate-400" />
                          </div>
                          <div className="mt-3">
                            <div className="text-sm font-extrabold text-emerald-700 flex items-center gap-1.5">
                              <CheckCircle2 size={15} />
                              <span>Meta Cloud Verified</span>
                            </div>
                            <p
                              className="text-[10px] font-mono text-slate-400 truncate mt-1"
                              title={whatsappStatus.phoneNumberId || ""}
                            >
                              Phone ID:{" "}
                              {whatsappStatus.phoneNumberId
                                ? `${whatsappStatus.phoneNumberId.slice(0, 10)}...`
                                : "Configured"}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Meta Health Status / Limitation Alert if any */}
                      {whatsappStatus.health?.canSendMessage === "LIMITED" &&
                        whatsappStatus.health?.limitations?.length > 0 && (
                          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
                            <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0 mt-0.5">
                              <AlertTriangle size={16} />
                            </div>
                            <div className="text-xs text-amber-900">
                              <span className="font-bold">
                                Meta Account Limitation Active:
                              </span>
                              <ul className="mt-1 list-disc list-inside space-y-0.5 text-amber-800">
                                {whatsappStatus.health.limitations.map(
                                  (info, idx) => (
                                    <li key={idx}>{info}</li>
                                  ),
                                )}
                              </ul>
                            </div>
                          </div>
                        )}

                      {whatsappStatus.health?.canSendMessage === "BLOCKED" && (
                        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3">
                          <div className="p-2 rounded-xl bg-rose-100 text-rose-700 shrink-0 mt-0.5">
                            <AlertCircle size={16} />
                          </div>
                          <div className="text-xs text-rose-900">
                            <span className="font-bold">
                              Meta Messaging Blocked:
                            </span>
                            <p className="mt-1 text-rose-800">
                              {whatsappStatus.health?.errors?.[0]
                                ?.error_description ||
                                "One or more nodes are blocked by Meta. Please check your Meta Business Suite."}
                            </p>
                            {whatsappStatus.health?.errors?.[0]
                              ?.possible_solution && (
                              <p className="mt-0.5 text-rose-700 font-medium">
                                Solution:{" "}
                                {
                                  whatsappStatus.health.errors[0]
                                    .possible_solution
                                }
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Current Tier & Automatic Upgrades Note */}
                      <div className="rounded-2xl bg-gradient-to-r from-emerald-50/60 to-blue-50/60 border border-emerald-100 p-4 flex items-start gap-3">
                        <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0 mt-0.5">
                          <Sparkles size={16} />
                        </div>
                        <div className="text-xs text-slate-800 space-y-1">
                          <span className="font-bold text-slate-900 block">
                            Current Messaging Limit:{" "}
                            {whatsappStatus.health?.tierName ||
                              "Tier 1K (1,000 / 24 hrs)"}
                          </span>
                          <p className="text-slate-600 leading-relaxed">
                            Meta calculates this tier based on your business
                            verification and sending history. When you maintain
                            a <strong>High Quality (GREEN)</strong> rating and
                            actively send campaigns, Meta automatically upgrades
                            your daily tier limit.
                          </p>
                        </div>
                      </div>

                      {/* Danger Zone: Only shown when WhatsApp is connected */}
                      <div className="border border-rose-200 bg-rose-50/40 rounded-2xl p-5 space-y-4">
                        <div className="flex items-center gap-2 text-rose-700">
                          <AlertTriangle size={18} />
                          <h4 className="font-bold text-sm">
                            Disconnect WhatsApp
                          </h4>
                        </div>
                        <p className="text-xs text-rose-900/80 font-medium leading-relaxed">
                          Disconnecting will remove your WhatsApp integration
                          credentials and pause message processing. You can
                          reconnect anytime.
                        </p>

                        {!showConfirmDisconnect ? (
                          <button
                            type="button"
                            onClick={() => {
                              setDisconnectError(null);
                              setShowConfirmDisconnect(true);
                            }}
                            className="px-4 py-2 border-2 border-rose-500 text-rose-600 hover:bg-rose-50 rounded-xl font-bold text-xs transition duration-150 flex items-center gap-1.5"
                          >
                            <Unplug size={14} />
                            <span>Disconnect WhatsApp</span>
                          </button>
                        ) : (
                          <div className="p-4 bg-white border border-rose-200 rounded-xl space-y-3 shadow-sm">
                            <p className="text-xs font-bold text-rose-900">
                              Are you sure you want to disconnect WhatsApp?
                            </p>
                            <ul className="text-xs text-rose-800 space-y-1 list-disc list-inside font-medium">
                              <li>
                                Remove WhatsApp credentials and system access
                                token
                              </li>
                              <li>
                                Delete synced message templates from database
                              </li>
                              <li>
                                Stop automated message sending & webhook
                                receiving
                              </li>
                              <li>
                                You can reconnect your account anytime later
                              </li>
                            </ul>

                            {disconnectError && (
                              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-semibold flex items-center gap-1.5">
                                <AlertCircle size={14} />
                                <span>{disconnectError}</span>
                              </div>
                            )}

                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={handleDisconnectWhatsApp}
                                disabled={disconnecting}
                                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50"
                              >
                                {disconnecting ? (
                                  <>
                                    <RefreshCw
                                      size={13}
                                      className="animate-spin"
                                    />
                                    <span>Disconnecting...</span>
                                  </>
                                ) : (
                                  <>
                                    <Trash2 size={13} />
                                    <span>Yes, Disconnect</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowConfirmDisconnect(false)}
                                disabled={disconnecting}
                                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="bg-gradient-to-r from-emerald-50/50 via-slate-50 to-emerald-50/30 border border-slate-200 rounded-2xl p-6 shadow-sm sm:flex sm:items-center sm:justify-between gap-4">
                        <div className="flex items-center gap-3.5 mb-4 sm:mb-0">
                          <div className="w-12 h-12 bg-emerald-50 border border-emerald-200 text-[#25D366] rounded-2xl flex items-center justify-center shrink-0">
                            <FaWhatsapp size={24} />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-800">
                              WhatsApp Cloud API Not Connected
                            </h3>
                            <p className="text-xs text-slate-500 font-medium mt-0.5">
                              Connect your official Meta WhatsApp Business
                              account via Embedded Signup to start receiving and
                              sending messages.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowConnectModal(true)}
                          className="shrink-0 px-5 py-2.5 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-xl font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition"
                        >
                          <FaWhatsapp size={15} />
                          <span>Connect WhatsApp</span>
                        </button>
                      </div>

                      {/* Expandable Manual / Direct API Configuration */}
                      <div className="mt-4 border border-slate-200/80 bg-white rounded-2xl shadow-sm overflow-hidden transition-all">
                        <button
                          type="button"
                          onClick={() => setIsManualExpanded(!isManualExpanded)}
                          className="w-full p-4 sm:p-5 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="flex items-center gap-3.5">
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                              <Key size={18} className="text-emerald-600" />
                            </div>
                            <div>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-800">
                                Manual / Direct API Configuration
                              </h4>
                              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 font-medium">
                                Connect using Phone Number ID, WABA ID &
                                Permanent Token (For portfolio owners & direct
                                Cloud API)
                              </p>
                            </div>
                          </div>
                          <div className="p-2 text-slate-400 hover:text-slate-600 rounded-lg">
                            {isManualExpanded ? (
                              <ChevronUp size={18} />
                            ) : (
                              <ChevronDown size={18} />
                            )}
                          </div>
                        </button>

                        {isManualExpanded && (
                          <div className="p-5 pt-0 border-t border-slate-100 animate-in fade-in duration-150">
                            <div className="bg-emerald-50/60 border border-emerald-200/70 rounded-xl p-3.5 mb-4 text-xs text-emerald-900 leading-relaxed mt-4">
                              <div className="font-bold text-emerald-950 mb-0.5 flex items-center gap-1.5">
                                <span>⚡</span>
                                <span>Direct WABA Connection:</span>
                              </div>
                              If your WhatsApp number is already registered
                              inside Meta Business Suite (WhatsApp Manager),
                              enter your credentials below to connect directly
                              without going through the Facebook login popup.
                            </div>

                            <form
                              onSubmit={handleManualConnectSubmit}
                              className="space-y-4"
                            >
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Phone Number ID */}
                                <div>
                                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                    Phone Number ID{" "}
                                    <span className="text-red-500">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    placeholder="e.g. 582910492817293"
                                    value={manualPhoneId}
                                    onChange={(e) =>
                                      setManualPhoneId(e.target.value)
                                    }
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                                  />
                                  <p className="text-[10px] text-slate-400 mt-1">
                                    Found in Meta Business Suite → WhatsApp
                                    Accounts → WhatsApp Manager → Phone Numbers
                                    table.
                                  </p>
                                </div>

                                {/* WABA ID */}
                                <div>
                                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                    WhatsApp Business Account (WABA) ID{" "}
                                    <span className="text-red-500">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    placeholder="e.g. 109283746592817"
                                    value={manualWabaId}
                                    onChange={(e) =>
                                      setManualWabaId(e.target.value)
                                    }
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                                  />
                                  <p className="text-[10px] text-slate-400 mt-1">
                                    Found in WhatsApp Manager → Account
                                    Settings. <strong>Note:</strong> Make sure
                                    to enter your WhatsApp Business Account
                                    (WABA) ID, not your Business Portfolio ID.
                                  </p>
                                </div>
                              </div>

                              {/* Permanent Access Token */}
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                                    Permanent Access Token / System User Token
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShowManualToken(!showManualToken)
                                    }
                                    className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700"
                                  >
                                    {showManualToken
                                      ? "Hide Token"
                                      : "Show Token"}
                                  </button>
                                </div>
                                <input
                                  type={showManualToken ? "text" : "password"}
                                  placeholder="EAAB... (Optional if configured in backend environment)"
                                  value={manualAccessToken}
                                  onChange={(e) =>
                                    setManualAccessToken(e.target.value)
                                  }
                                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                                />
                                <p className="text-[10px] text-slate-400 mt-1">
                                  Generated in Meta Business Settings → System
                                  Users (with{" "}
                                  <code className="text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded font-mono">
                                    whatsapp_business_management
                                  </code>{" "}
                                  &{" "}
                                  <code className="text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded font-mono">
                                    whatsapp_business_messaging
                                  </code>
                                  ).
                                </p>
                              </div>

                              {manualConnectError && (
                                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs font-semibold flex items-center gap-2">
                                  <AlertCircle size={15} className="shrink-0" />
                                  <span>{manualConnectError}</span>
                                </div>
                              )}

                              <div className="flex items-center justify-end gap-2 pt-2">
                                <button
                                  type="button"
                                  onClick={() => setIsManualExpanded(false)}
                                  className="px-4 py-2.5 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={savingManualConnect}
                                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition flex items-center gap-2 disabled:opacity-50"
                                >
                                  {savingManualConnect ? (
                                    <>
                                      <RefreshCw
                                        size={14}
                                        className="animate-spin"
                                      />
                                      <span>Verifying & Connecting...</span>
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 size={14} />
                                      <span>Verify & Connect WhatsApp</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </form>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ═══════════════════════════════════════════════════════════
                  SUB-CONNECTOR 2: FACEBOOK MESSENGER
                  ═══════════════════════════════════════════════════════════ */}
              {selectedConnector === "facebook" && (
                <form
                  onSubmit={handleSaveFacebook}
                  className="card p-6 border border-slate-100 space-y-6"
                >
                  <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        <FaFacebookMessenger className="text-[#0084FF] text-base" />
                        <span>Facebook Messenger Connector Settings</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Configure your Facebook Page credentials to receive and
                        send Messenger chats in the unified inbox.
                      </p>
                    </div>
                    {metaChannels.facebook.connected && (
                      <button
                        type="button"
                        onClick={() => handleDisconnectMeta("FACEBOOK")}
                        className="px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg transition"
                      >
                        Disconnect Messenger
                      </button>
                    )}
                  </div>

                                 {/* One-Click Connect (primary) */}
                {!metaChannels.facebook.connected && (
                  <div className="bg-gradient-to-r from-blue-50/60 via-slate-50 to-blue-50/40 border border-blue-200/60 rounded-2xl p-5 shadow-sm sm:flex sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-3.5 mb-4 sm:mb-0">
                      <div className="w-12 h-12 bg-[#1877F2] text-white rounded-2xl flex items-center justify-center shrink-0 shadow-sm">
                        <FaFacebookMessenger size={20} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">
                          One-Click Connect
                        </h4>
                        <p className="text-xs text-slate-500 font-medium mt-0.5">
                          Connect your Facebook Page and linked Instagram
                          account automatically — no tokens to paste.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMetaConnectTargetChannel("FACEBOOK");
                        setShowFacebookConnectModal(true);
                      }}
                      className="shrink-0 px-5 py-2.5 bg-[#1877F2] hover:bg-[#166FE5] text-white rounded-xl font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition"
                    >
                      <FaFacebookMessenger size={15} />
                      <span>Connect with Facebook</span>
                    </button>
                  </div>
                )}


                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="label text-xs font-semibold text-slate-700">
                          Facebook Page ID
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 1226679347185529"
                          value={metaForm.facebookPageId}
                          onChange={(e) =>
                            setMetaForm({
                              ...metaForm,
                              facebookPageId: e.target.value,
                            })
                          }
                          className="input text-xs mt-1 font-mono"
                        />
                        <p className="text-[10px] text-slate-450 mt-1">
                          Numeric ID of your Facebook Page (e.g. Sudo Reply)
                        </p>
                      </div>
                      <div>
                        <label className="label text-xs font-semibold text-slate-700">
                          Page Display Name
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Sudo Reply"
                          value={metaForm.facebookPageName}
                          onChange={(e) =>
                            setMetaForm({
                              ...metaForm,
                              facebookPageName: e.target.value,
                            })
                          }
                          className="input text-xs mt-1"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="label text-xs font-semibold text-slate-700">
                        Page Access Token
                      </label>
                      <div className="relative mt-1">
                        <input
                          type={showMetaToken ? "text" : "password"}
                          placeholder={
                            metaChannels.facebook.hasToken
                              ? "•••••••••••••••••••••••• (Token securely stored)"
                              : "Paste Page Access Token here..."
                          }
                          value={metaForm.facebookPageAccessToken}
                          onChange={(e) =>
                            setMetaForm({
                              ...metaForm,
                              facebookPageAccessToken: e.target.value,
                            })
                          }
                          className="input text-xs pr-10 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowMetaToken(!showMetaToken)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                        >
                          {showMetaToken ? (
                            <EyeOff size={14} />
                          ) : (
                            <Eye size={14} />
                          )}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 mt-2 text-[11px] text-slate-500 font-medium">
                        <ShieldCheck
                          size={14}
                          className="text-emerald-600 shrink-0"
                        />
                        <span>
                          Stored securely with AES-256-GCM enterprise
                          encryption.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Setup Tip */}
                  <div className="p-3.5 bg-blue-50/60 border border-blue-100 rounded-xl text-xs text-blue-900 flex items-start gap-2.5">
                    <span className="text-[#0084FF] text-base shrink-0 mt-0.5">
                      ℹ️
                    </span>
                    <div>
                      <p className="font-bold">Messenger Connection Tip</p>
                      <p className="text-[11px] text-blue-800/90 mt-0.5">
                        Ensure your Facebook Page has approved messaging
                        permissions in Meta App Dashboard, and webhook
                        subscriptions for <strong>messages</strong> and{" "}
                        <strong>messaging_postbacks</strong> are active.
                      </p>
                    </div>
                  </div>

                  {/* Save Button */}
                  <div className="pt-4 flex items-center justify-end border-t border-slate-100">
                    <button
                      type="submit"
                      disabled={metaSaving}
                      className="btn-primary py-2 px-5 text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                    >
                      {metaSaving ? (
                        <RefreshCw size={14} className="animate-spin" />
                      ) : (
                        <Save size={14} />
                      )}
                      <span>Save Facebook Connector</span>
                    </button>
                  </div>
                </form>
              )}

              {/* ═══════════════════════════════════════════════════════════
                  SUB-CONNECTOR 3: INSTAGRAM DIRECT
                  ═══════════════════════════════════════════════════════════ */}
              {selectedConnector === "instagram" && (
                <form
                  onSubmit={handleSaveInstagram}
                  className="card p-6 border border-slate-100 space-y-6"
                >
                  <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        <FaInstagram className="text-[#E1306C] text-base" />
                        <span>Instagram Direct Connector Settings</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Connect your Instagram Professional / Business account
                        to handle customer direct messages and story replies.
                      </p>
                    </div>
                    {metaChannels.instagram.connected && (
                      <button
                        type="button"
                        onClick={() => handleDisconnectMeta("INSTAGRAM")}
                        className="px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg transition"
                      >
                        Disconnect Instagram
                      </button>
                    )}
                  </div>

                                    {/* One-Click Connect for Instagram */}
                  {!metaChannels.instagram.connected && (
                    <div className="bg-gradient-to-r from-pink-50/70 via-slate-50 to-pink-50/40 border border-pink-200/70 rounded-2xl p-5 shadow-sm sm:flex sm:items-center sm:justify-between gap-4">
                      <div className="flex items-center gap-3.5 mb-4 sm:mb-0">
                        <div className="w-12 h-12 bg-gradient-to-tr from-[#FD1D1D] via-[#E1306C] to-[#833AB4] text-white rounded-2xl flex items-center justify-center shrink-0 shadow-sm">
                          <FaInstagram size={22} />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">
                            One-Click Instagram Connect
                          </h4>
                          <p className="text-xs text-slate-500 font-medium mt-0.5">
                            Connect your Instagram Professional account automatically through Meta Login.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMetaConnectTargetChannel("INSTAGRAM");
                          setShowFacebookConnectModal(true);
                        }}
                        className="shrink-0 px-5 py-2.5 bg-gradient-to-r from-[#FD1D1D] via-[#E1306C] to-[#833AB4] hover:opacity-95 text-white rounded-xl font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition"
                      >
                        <FaInstagram size={15} />
                        <span>Connect Instagram</span>
                      </button>
                    </div>
                  )}

                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="label text-xs font-semibold text-slate-700">
                          Instagram Account ID (IGBA ID)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 17841400000000"
                          value={metaForm.instagramAccountId}
                          onChange={(e) =>
                            setMetaForm({
                              ...metaForm,
                              instagramAccountId: e.target.value,
                            })
                          }
                          className="input text-xs mt-1 font-mono"
                        />
                        <p className="text-[10px] text-slate-450 mt-1">
                          ID of your connected Instagram Business Account
                        </p>
                      </div>
                      <div>
                        <label className="label text-xs font-semibold text-slate-700">
                          Instagram Username / Handle
                        </label>
                        <div className="relative mt-1">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">
                            @
                          </span>
                          <input
                            type="text"
                            placeholder="sudoreply"
                            value={metaForm.instagramUsername}
                            onChange={(e) =>
                              setMetaForm({
                                ...metaForm,
                                instagramUsername: e.target.value.replace(
                                  /^@/,
                                  "",
                                ),
                              })
                            }
                            className="input text-xs pl-7"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Shared Meta Token Status Banner */}
                    {metaChannels.facebook.hasToken ? (
                      <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/80 p-3.5 flex items-start gap-2.5">
                        <CheckCircle2
                          size={16}
                          className="text-emerald-600 shrink-0 mt-0.5"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-emerald-900">
                            Meta Access Token Linked & Active
                          </span>
                          <p className="text-emerald-700/90 text-[11px] mt-0.5">
                            Instagram Direct uses your verified Meta Page Access
                            Token (encrypted with AES-256-GCM).
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="label text-xs font-semibold text-slate-700">
                          Meta Page Access Token (Required for Instagram API)
                        </label>
                        <div className="relative mt-1">
                          <input
                            type={showMetaToken ? "text" : "password"}
                            placeholder="Paste Page Access Token here..."
                            value={metaForm.facebookPageAccessToken}
                            onChange={(e) =>
                              setMetaForm({
                                ...metaForm,
                                facebookPageAccessToken: e.target.value,
                              })
                            }
                            className="input text-xs pr-10 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setShowMetaToken(!showMetaToken)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                          >
                            {showMetaToken ? (
                              <EyeOff size={14} />
                            ) : (
                              <Eye size={14} />
                            )}
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 mt-2 text-[11px] text-slate-500 font-medium">
                          <ShieldCheck
                            size={14}
                            className="text-emerald-600 shrink-0"
                          />
                          <span>
                            Stored securely with AES-256-GCM enterprise
                            encryption.
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Setup Tip */}
                  <div className="p-3.5 bg-pink-50/60 border border-pink-100 rounded-xl text-xs text-pink-900 flex items-start gap-2.5">
                    <span className="text-[#E1306C] text-base shrink-0 mt-0.5">
                      ℹ️
                    </span>
                    <div>
                      <p className="font-bold">Instagram Setup Checklist</p>
                      <p className="text-[11px] text-pink-800/90 mt-0.5 leading-relaxed">
                        1. Ensure your Instagram account is set to{" "}
                        <strong>Business</strong> or <strong>Creator</strong>.
                        <br />
                        2. Connect your Instagram account to your Facebook Page
                        in Meta Business Suite.
                        <br />
                        3. In the Instagram app, go to Settings &gt; Messages
                        and story replies &gt; Connected tools, and enable{" "}
                        <strong>Allow access to messages</strong>.
                      </p>
                    </div>
                  </div>

                  {/* Save Button */}
                  <div className="pt-4 flex items-center justify-end border-t border-slate-100">
                    <button
                      type="submit"
                      disabled={metaSaving}
                      className="btn-primary py-2 px-5 text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                    >
                      {metaSaving ? (
                        <RefreshCw size={14} className="animate-spin" />
                      ) : (
                        <Save size={14} />
                      )}
                      <span>Save Instagram Connector</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Tab 3: Developer Settings (Webhooks & Sockets) - Commented out
          {activeTab === "developer" && (
            <form onSubmit={handleWebhookSave} className="space-y-4">
              <h2 className="text-base font-bold text-slate-800 pb-3 border-b border-slate-50">
                Webhook Web Hooks & Client API Keys
              </h2>

              <div>
                <label className="label text-xs">Callback Webhook URL</label>
                <input
                  type="url"
                  value={webhook.url}
                  onChange={(e) =>
                    setWebhook({ ...webhook, url: e.target.value })
                  }
                  className="input text-xs font-mono"
                  required
                />
                <p className="text-[10px] text-slate-400 mt-1 font-medium">
                  We post raw incoming WhatsApp event objects to this URL.
                </p>
              </div>

              <div>
                <label className="label text-xs">Verify Webhook Token</label>
                <div className="relative">
                  <input
                    type={showVerifyToken ? "text" : "password"}
                    value={webhook.token}
                    onChange={(e) =>
                      setWebhook({ ...webhook, token: e.target.value })
                    }
                    className="input text-xs font-mono pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowVerifyToken(!showVerifyToken)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-650 transition"
                  >
                    {showVerifyToken ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="label text-xs">System API Private Key</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={webhook.apiKey}
                    readOnly
                    className="input text-xs font-mono bg-slate-50"
                  />
                  <button
                    type="button"
                    onClick={copyApiKey}
                    className="btn-secondary px-3 flex items-center justify-center shrink-0"
                    title="Copy API Key"
                  >
                    {copiedKey ? (
                      <CheckCircle2 size={15} className="text-[#125EF2]" />
                    ) : (
                      <Copy size={15} />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end border-t border-slate-50">
                <button
                  type="submit"
                  className="btn-primary py-2 px-4 text-xs font-bold flex items-center gap-1.5"
                >
                  <Save size={14} />
                  <span>Save Integration Webhooks</span>
                </button>
              </div>
            </form>
          )}
          */}

          {/* Tab 4: Tags Management - UNCHANGED */}
          {activeTab === "tags" && (
            <div className="space-y-6">
              <div className="pb-3 border-b border-slate-50 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-800">
                    Tag & Auto-Routing Settings
                  </h2>
                  <p className="text-[10px] text-slate-400 font-medium">
                    Define customer tags and priority values for automatic agent
                    assignment.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchTags}
                  className="btn-secondary py-1.5 px-3 text-[10px] flex items-center gap-1 shadow-sm hover:shadow"
                  disabled={loadingTags}
                >
                  <RefreshCw
                    size={12}
                    className={loadingTags ? "animate-spin" : ""}
                  />
                  <span>Refresh Tags</span>
                </button>
              </div>

              {tagError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-650 font-semibold flex items-center gap-1.5">
                  <AlertCircle size={14} />
                  <span>{tagError}</span>
                </div>
              )}

              <div className="grid gap-6 lg:grid-cols-3">
                <div className="bg-slate-50/50 rounded-2xl border border-slate-100 p-5 space-y-4">
                  <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Plus size={14} className="text-[#125EF2]" />
                    <span>Create New Segment Tag</span>
                  </h3>

                  <form onSubmit={handleCreateTag} className="space-y-3">
                    <div>
                      <label className="label text-[10px] uppercase font-bold text-slate-400">
                        Tag Name *
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. VIP, Hot Lead, Support"
                        value={newTag.name}
                        onChange={(e) =>
                          setNewTag({ ...newTag, name: e.target.value })
                        }
                        className="input text-xs bg-white"
                        required
                      />
                    </div>

                    <div>
                      <label className="label text-[10px] uppercase font-bold text-slate-400">
                        Routing Priority *
                      </label>
                      <select
                        value={newTag.priority}
                        onChange={(e) =>
                          setNewTag({ ...newTag, priority: e.target.value })
                        }
                        className="input text-xs bg-white font-medium"
                      >
                        <option value={1}>
                          1 (Highest Priority - e.g. VIP)
                        </option>
                        <option value={2}>
                          2 (High Priority - e.g. Hot Lead)
                        </option>
                        <option value={3}>
                          3 (Medium Priority - e.g. General Support)
                        </option>
                        <option value={4}>
                          4 (Low Priority - e.g. Feedback)
                        </option>
                        <option value={5}>
                          5 (Lowest Priority - e.g. Spam)
                        </option>
                      </select>
                      <p className="text-[9px] text-slate-400 mt-1 font-medium leading-normal">
                        Contacts matching higher priority tags are assigned
                        first.
                      </p>
                    </div>

                    <div>
                      <label className="label text-[10px] uppercase font-bold text-slate-400">
                        Description
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Optional description..."
                        value={newTag.description}
                        onChange={(e) =>
                          setNewTag({ ...newTag, description: e.target.value })
                        }
                        className="input text-xs bg-white resize-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loadingTags}
                      className="btn-primary w-full py-2 text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <Plus size={13} />
                      <span>Add Priority Tag</span>
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-2 space-y-2">
                  <h3 className="text-xs font-bold text-slate-700">
                    Existing Priority Tags
                  </h3>
                  <div className="border border-slate-100 rounded-2xl overflow-hidden bg-white">
                    <div className="overflow-x-auto max-h-[300px]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100 font-bold text-slate-450">
                            <th className="p-3">Tag Name</th>
                            <th className="p-3 text-center">Priority</th>
                            <th className="p-3">Description</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {loadingTags ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="p-8 text-center text-slate-400"
                              >
                                Loading tags...
                              </td>
                            </tr>
                          ) : tags.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="p-8 text-center text-slate-450 italic"
                              >
                                No tags created yet. Add one on the left!
                              </td>
                            </tr>
                          ) : (
                            tags.map((tag) => {
                              const getBadgeColor = (p) => {
                                if (p === 1)
                                  return "bg-rose-50 border border-rose-100 text-rose-700";
                                if (p === 2)
                                  return "bg-amber-50 border border-amber-100 text-amber-700";
                                if (p === 3)
                                  return "bg-blue-50 border border-blue-100 text-blue-700";
                                return "bg-slate-50 border border-slate-100 text-slate-600";
                              };

                              return (
                                <tr
                                  key={tag.id}
                                  className="hover:bg-slate-50/30 transition"
                                >
                                  <td className="p-3">
                                    <span
                                      className={`inline-flex rounded-full px-2.5 py-0.5 font-bold ${getBadgeColor(tag.priority)}`}
                                    >
                                      {tag.name}
                                    </span>
                                  </td>
                                  <td className="p-3 text-center font-bold text-slate-800">
                                    {tag.priority}
                                  </td>
                                  <td
                                    className="p-3 text-slate-500 font-medium max-w-[200px] truncate"
                                    title={tag.description}
                                  >
                                    {tag.description || "N/A"}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab: WhatsApp Calling */}
          {activeTab === "calls" && userRole === "admin" && <CallSettings />}

          {/* Tab 5: Auto-Reopen Rules - UNCHANGED */}
          {activeTab === "reopen" && (
            <form onSubmit={handleReopenSave} className="space-y-6">
              <div className="pb-3 border-b border-slate-50 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-800">
                    Auto-Reopen Rules & Policies
                  </h2>
                  <p className="text-[10px] text-slate-400 font-medium">
                    Configure rules for when closed/resolved customer chats
                    receive new replies.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchReopenConfig}
                  className="btn-secondary py-1.5 px-3 text-[10px] flex items-center gap-1 shadow-sm hover:shadow"
                  disabled={loadingReopen}
                >
                  <RefreshCw
                    size={12}
                    className={loadingReopen ? "animate-spin" : ""}
                  />
                  <span>Refresh Settings</span>
                </button>
              </div>

              {reopenError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-655 font-semibold flex items-center gap-1.5">
                  <AlertCircle size={14} />
                  <span>{reopenError}</span>
                </div>
              )}

              {loadingReopen ? (
                <div className="text-center text-xs text-slate-400 py-12">
                  Loading configurations...
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-start gap-3 p-4 bg-slate-50/50 rounded-2xl border border-slate-100/80">
                    <input
                      type="checkbox"
                      id="enabled"
                      checked={reopenConfig.enabled}
                      onChange={(e) =>
                        setReopenConfig({
                          ...reopenConfig,
                          enabled: e.target.checked,
                        })
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-[#125EF2] focus:ring-[#125EF2] cursor-pointer"
                    />
                    <div>
                      <label
                        htmlFor="enabled"
                        className="text-xs font-bold text-slate-700 cursor-pointer select-none"
                      >
                        Enable Conversation Auto-Reopen
                      </label>
                      <p className="text-[10px] text-slate-400 font-medium mt-1 leading-normal">
                        When checked, incoming customer messages will
                        automatically reopen resolved or closed conversations
                        within the defined reopen window.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="label text-xs font-bold text-slate-750">
                        Reopen Window (Hours)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={720}
                        value={reopenConfig.reopenWindowHours}
                        onChange={(e) =>
                          setReopenConfig({
                            ...reopenConfig,
                            reopenWindowHours: e.target.value,
                          })
                        }
                        className="input text-xs mt-1"
                        required
                        disabled={!reopenConfig.enabled}
                      />
                      <p className="text-[9px] text-slate-450 mt-1 leading-normal">
                        Time window (in hours) after resolution where a customer
                        reply reopens the ticket. Suggestion: 72 hours (3 days).
                      </p>
                    </div>

                    <div>
                      <label className="label text-xs font-bold text-slate-750">
                        Max Reopen Count
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={reopenConfig.maxReopenCount}
                        onChange={(e) =>
                          setReopenConfig({
                            ...reopenConfig,
                            maxReopenCount: e.target.value,
                          })
                        }
                        className="input text-xs mt-1"
                        required
                        disabled={!reopenConfig.enabled}
                      />
                      <p className="text-[9px] text-slate-450 mt-1 leading-normal">
                        Maximum number of times a single conversation is allowed
                        to reopen automatically to prevent endless loops.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-4 bg-slate-50/50 rounded-2xl border border-slate-100/80">
                    <input
                      type="checkbox"
                      id="smartFilterEnabled"
                      checked={reopenConfig.smartFilterEnabled}
                      onChange={(e) =>
                        setReopenConfig({
                          ...reopenConfig,
                          smartFilterEnabled: e.target.checked,
                        })
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-[#125EF2] focus:ring-[#125EF2] cursor-pointer"
                      disabled={!reopenConfig.enabled}
                    />
                    <div>
                      <label
                        htmlFor="smartFilterEnabled"
                        className="text-xs font-bold text-slate-700 cursor-pointer select-none"
                      >
                        Enable Smart Junk Message Filtering
                      </label>
                      <p className="text-[10px] text-slate-400 font-medium mt-1 leading-normal">
                        When active, simple polite words (e.g. "thanks", "thank
                        you", "ok", "thumbs up") will be ignored and will not
                        reopen closed conversations.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="label text-xs font-bold text-slate-750">
                      Reassignment Strategy
                    </label>
                    <select
                      value={reopenConfig.assignmentStrategy}
                      onChange={(e) =>
                        setReopenConfig({
                          ...reopenConfig,
                          assignmentStrategy: e.target.value,
                        })
                      }
                      className="input text-xs mt-1 font-medium bg-white"
                      disabled={!reopenConfig.enabled}
                    >
                      <option value="original_agent">
                        Assign back to Original Agent (Default)
                      </option>
                      <option value="unassigned_pool">
                        Move to Unassigned Conversations Pool
                      </option>
                    </select>
                    <p className="text-[9px] text-slate-450 mt-1 leading-normal">
                      <strong>Original Agent:</strong> Assigns the reopened chat
                      directly back to the last operator who resolved it.
                      <br />
                      <strong>Unassigned Pool:</strong> Resets assignment,
                      allowing any online team member to assign the chat to
                      themselves.
                    </p>
                  </div>

                  <div className="pt-4 flex items-center justify-end border-t border-slate-50">
                    <button
                      type="submit"
                      className="btn-primary py-2 px-4 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Save size={14} />
                      <span>Save Rules & Policies</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}

          {/* Tab: Integrations (App Store & Gateway) */}
          {(activeTab === "integrations" || activeTab === "payment") && (
            <IntegrationsStore />
          )}
        </div>
      </div>

            {showConnectModal && (
        <WhatsAppConnect
          onSuccess={(data) => {
            setShowConnectModal(false);
            fetchWhatsappStatusData();
            fetchWhatsappConfig();
            toast.success("WhatsApp connected successfully!");
          }}
          onClose={() => setShowConnectModal(false)}
        />
      )}

        {showFacebookConnectModal && (
        <FacebookConnect
          targetChannel={metaConnectTargetChannel}
          onSuccess={(data) => {
            setShowFacebookConnectModal(false);
            fetchMetaChannels();
            toast.success("Channel connected successfully!");
          }}
          onClose={() => setShowFacebookConnectModal(false)}
        />
      )}
    </div>
  );
}

// tenant-web/src/pages/dashboard/Team.jsx (do not remove this comment)
import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  UserCheck,
  Plus,
  Mail,
  Shield,
  MessageSquare,
  Trash2,
  X,
  Edit2,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
} from "lucide-react";
import {
  createTenantUser,
  getTenantUsers,
  updateTenantUser,
  deleteTenantUser,
  deactivateTenantUser,
  reactivateTenantUser,
  approveUserPasswordChange,
  rejectUserPasswordChange,
  approveUserForgotPassword,
  rejectUserForgotPassword,
  getUserForgotPasswordLink,
} from "../../api/auth";
import { useFormHandler } from "../../hooks/useFormHandler";
import {
  createUserSchema,
  updateUserSchema,
} from "../../validations/user.validation";
import FormError from "../../components/FormError";
import { getTags, assignUserToTag, removeUserFromTag } from "../../api/tag";
import { useConfirm } from "../../context/ConfirmContext";
import { useToast } from "../../context/ToastContext";

export default function Team() {
  const confirm = useConfirm();
  const toast = useToast();

  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Tag list state for matching
  const [systemTags, setSystemTags] = useState([]);

  const fetchTagsList = async () => {
    const res = await getTags();
    if (res.success) {
      setSystemTags(res.data || []);
    }
  };

  const getAgentTags = (agentId) => {
    return systemTags.filter(
      (tag) => tag.userTags && tag.userTags.some((ut) => ut.userId === agentId),
    );
  };

  // Modals state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);

  // Active Action State
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState("");

  // Delete & Reassign Modal State
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingAgent, setDeletingAgent] = useState(null);
  const [reassignOption, setReassignOption] = useState("reassign"); // "reassign" | "unassign"
  const [selectedTargetAgentId, setSelectedTargetAgentId] = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);

  // We still keep editingAgent.id to track which user we are editing
  const [editingAgent, setEditingAgent] = useState({
    id: "",
    name: "",
    email: "",
  });

  // 1. Hook for Inviting New Agent
  const inviteForm = useFormHandler({
    schema: createUserSchema,
    defaultValues: { name: "", email: "", password: "" },
    onSubmitService: createTenantUser,
    onSuccess: () => {
      setShowInviteModal(false);
      inviteForm.reset();
      toast.success("Agent created successfully!");
      fetchTeam();
    },
  });

  // 2. Hook for Editing Existing Agent
  const editForm = useFormHandler({
    schema: updateUserSchema,
    defaultValues: { name: "", email: "" },
    onSubmitService: (data) => updateTenantUser(editingAgent.id, data),
    onSuccess: () => {
      setShowEditModal(false);
      toast.success("Teammate updated successfully!");
      fetchTeam();
    },
  });

  // Fetch team members from backend & combine with local owner details
  const fetchTeam = async () => {
    fetchTagsList();
    setLoading(true);
    setError("");
    try {
      // 1️⃣ Determine Owner Info from localStorage
      const storedUserStr = localStorage.getItem("user");
      let ownerInfo = null;
      if (storedUserStr) {
        try {
          const storedUser = JSON.parse(storedUserStr);
          if (storedUser.type === "TENANT") {
            ownerInfo = {
              id: "owner-admin",
              name: storedUser.name || "Company Admin",
              email: storedUser.email,
              role: "admin",
              status: "active",
              activeChats: 0,
              maxChats: 10,
              isOwner: true,
            };
          }
        } catch (e) {
          console.error("Failed to parse local storage user:", e);
        }
      }

      // 2️⃣ Fetch actual User records from backend
      const res = await getTenantUsers();
      if (res.success && res.data?.users) {
                const fetchedAgents = res.data.users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: "agent", // Users automatically default to support agents
          status: u.isActive ? "active" : "offline",
          isActive: u.isActive,
          assignedContactCount: u.assignedContactCount || 0,
          activeChats: 0,
          maxChats: 15,
          passwordChangeRequested: Boolean(u.passwordChangeRequested),
          passwordChangeRequestedAt: u.passwordChangeRequestedAt || null,
          passwordChangeApprovedAt: u.passwordChangeApprovedAt || null,
          canChangePassword: Boolean(u.canChangePassword),
          forgotPasswordRequested: Boolean(u.forgotPasswordRequested),
          forgotPasswordRequestedAt: u.forgotPasswordRequestedAt || null,
          forgotPasswordEmailSentAt: u.forgotPasswordEmailSentAt || null,
          forgotPasswordEmailError: u.forgotPasswordEmailError || null,
        }));

        // Combine owner row on top
        setAgents(ownerInfo ? [ownerInfo, ...fetchedAgents] : fetchedAgents);
      } else {
        setError(res.message || "Failed to retrieve team members.");
      }
    } catch (err) {
      console.error(err);
      setError("Error connecting to server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTeam();
  }, []);

  // Invite Agent Handler
  const handleInvite = async (e) => {
    e.preventDefault();
    if (
      !newAgent.name.trim() ||
      !newAgent.email.trim() ||
      !newAgent.password.trim()
    )
      return;

    setModalLoading(true);
    setModalError("");

    const result = await createTenantUser({
      name: newAgent.name,
      email: newAgent.email,
      password: newAgent.password,
    });

    if (result.success) {
      setShowInviteModal(false);
      setNewAgent({ name: "", email: "", password: "" });
      toast.success("Agent created successfully!");
      fetchTeam();
    } else {
      setModalError(result.message);
    }
    setModalLoading(false);
  };

  // Edit Agent Handler
  const handleEdit = async (e) => {
    e.preventDefault();
    if (!editingAgent.name.trim() || !editingAgent.email.trim()) return;

    setModalLoading(true);
    setModalError("");

    const result = await updateTenantUser(editingAgent.id, {
      name: editingAgent.name,
      email: editingAgent.email,
    });

    if (result.success) {
      setShowEditModal(false);
      setEditingAgent({ id: "", name: "", email: "" });
      toast.success("Teammate updated successfully!");
      fetchTeam();
    } else {
      setModalError(result.message);
    }
    setModalLoading(false);
  };

  // Toggle user activation state (Deactivate / Reactivate)
  const handleToggleActivation = async (agentId, isActive, name) => {
    const action = isActive ? "deactivate" : "reactivate";
    const ok = await confirm({
      type: isActive ? "warning" : "info",
      title: `${isActive ? "Deactivate" : "Reactivate"} Agent?`,
      message: `Are you sure you want to ${action} agent "${name}"?`,
      confirmLabel: isActive ? "Deactivate" : "Reactivate",
    });
    if (ok) {
      try {
        const res = isActive
          ? await deactivateTenantUser(agentId)
          : await reactivateTenantUser(agentId);

        if (res.success) {
          toast.success(
            `Agent "${name}" ${isActive ? "deactivated" : "reactivated"}.`,
          );
          fetchTeam();
        } else {
          toast.error(res.message || `Failed to ${action} user.`);
        }
      } catch (err) {
        console.error(err);
        toast.error(`Error executing user ${action}.`);
      }
    }
  };

    const [passwordActionLoading, setPasswordActionLoading] = useState({});
  const [resetLinksByUser, setResetLinksByUser] = useState({});

  const formatShortTime = (dateStr) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const handleApprovePasswordChange = async (agent) => {
    setPasswordActionLoading((prev) => ({
      ...prev,
      [`pwd-${agent.id}`]: true,
    }));
    try {
      const res = await approveUserPasswordChange(agent.id);
      if (res.success) {
        toast.success(
          `Password change unlocked for ${agent.name} for 24 hours.`,
        );
        fetchTeam();
      } else {
        toast.error(res.message || "Failed to approve password change.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Error approving password change.");
    } finally {
      setPasswordActionLoading((prev) => ({
        ...prev,
        [`pwd-${agent.id}`]: false,
      }));
    }
  };

  const handleRejectPasswordChange = async (agent) => {
    setPasswordActionLoading((prev) => ({
      ...prev,
      [`pwd-${agent.id}`]: true,
    }));
    try {
      const res = await rejectUserPasswordChange(agent.id);
      if (res.success) {
        toast.success(`Password change request rejected for ${agent.name}.`);
        fetchTeam();
      } else {
        toast.error(res.message || "Failed to reject password change.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Error rejecting password change.");
    } finally {
      setPasswordActionLoading((prev) => ({
        ...prev,
        [`pwd-${agent.id}`]: false,
      }));
    }
  };

  const handleApproveForgotPassword = async (agent) => {
    setPasswordActionLoading((prev) => ({
      ...prev,
      [`forgot-${agent.id}`]: true,
    }));
    try {
      const res = await approveUserForgotPassword(agent.id);
      if (res.success) {
        if (res.data?.emailSent) {
          toast.success(`Reset email sent to ${agent.email}`);
        } else {
          toast.error("Could not send reset email");
          if (res.data?.resetLink) {
            setResetLinksByUser((prev) => ({
              ...prev,
              [agent.id]: res.data.resetLink,
            }));
          }
        }
        fetchTeam();
      } else {
        toast.error(res.message || "Failed to approve password reset.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Error approving password reset.");
    } finally {
      setPasswordActionLoading((prev) => ({
        ...prev,
        [`forgot-${agent.id}`]: false,
      }));
    }
  };

  const handleRejectForgotPassword = async (agent) => {
    setPasswordActionLoading((prev) => ({
      ...prev,
      [`forgot-${agent.id}`]: true,
    }));
    try {
      const res = await rejectUserForgotPassword(agent.id);
      if (res.success) {
        toast.success(`Password reset request rejected for ${agent.name}.`);
        fetchTeam();
      } else {
        toast.error(res.message || "Failed to reject password reset.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Error rejecting password reset.");
    } finally {
      setPasswordActionLoading((prev) => ({
        ...prev,
        [`forgot-${agent.id}`]: false,
      }));
    }
  };

  const handleCopyResetLink = async (agent) => {
    try {
      let link = resetLinksByUser[agent.id];
      if (!link) {
        const res = await getUserForgotPasswordLink(agent.id);
        if (res.success && res.data?.resetLink) {
          link = res.data.resetLink;
          setResetLinksByUser((prev) => ({ ...prev, [agent.id]: link }));
        } else {
          toast.error(res.message || "Could not retrieve reset link.");
          return;
        }
      }
      await navigator.clipboard.writeText(link);
      toast.success("Password reset link copied to clipboard.");
    } catch (err) {
      console.error(err);
      toast.error("Failed to copy reset link.");
    }
  };

    // Open Delete Agent Modal
  const openDeleteModal = (agent) => {
    const otherActiveAgents = agents.filter(
      (a) => !a.isOwner && a.isActive && a.id !== agent.id,
    );
    setDeletingAgent(agent);
    if (otherActiveAgents.length > 0) {
      setReassignOption("reassign");
      setSelectedTargetAgentId(otherActiveAgents[0].id);
    } else {
      setReassignOption("unassign");
      setSelectedTargetAgentId("");
    }
    setShowDeleteModal(true);
  };

  // Confirm Delete Agent
  const handleConfirmDelete = async () => {
    if (!deletingAgent) return;

    const reassignTo =
      reassignOption === "reassign" && selectedTargetAgentId
        ? selectedTargetAgentId
        : null;

    setDeleteLoading(true);
    try {
      const res = await deleteTenantUser(deletingAgent.id, reassignTo);
      if (res.success) {
        toast.success(`Agent "${deletingAgent.name}" deleted successfully.`);
        setShowDeleteModal(false);
        setDeletingAgent(null);
        fetchTeam();
      } else {
        toast.error(res.message || "Failed to delete agent.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Error executing delete action.");
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <UserCheck className="text-[#125EF2]" size={24} />
            <span>Agent & Team Management</span>
          </h1>
          <p className="text-xs text-[color:var(--muted)] font-medium mt-1">
            Invite teammates and configure access roles for chat console
            operations.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={fetchTeam}
            className="btn-secondary flex items-center justify-center gap-1.5 py-2 px-3.5 text-xs shadow-sm hover:shadow transition"
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Sync Team</span>
          </button>

          <button
            onClick={() => {
              setModalError("");
              setShowInviteModal(true);
            }}
            className="btn-primary flex items-center justify-center gap-2 text-sm shadow-sm"
          >
            <Plus size={16} />
            <span>Invite Agent</span>
          </button>
        </div>
      </div>

      {/* Agents Grid List */}
      <div className="card border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <RefreshCw className="w-8 h-8 text-[#125EF2] animate-spin mb-2" />
              <p className="text-xs text-slate-400 font-semibold">
                Loading team members...
              </p>
            </div>
          ) : error ? (
            <div className="p-12 text-center">
              <AlertCircle className="mx-auto w-10 h-10 text-rose-500 mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                Failed to load team
              </p>
              <p className="text-xs text-rose-500 mt-1">{error}</p>
              <button
                onClick={fetchTeam}
                className="mt-4 btn-secondary py-1.5 px-3 rounded-lg text-xs"
              >
                Try Again
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-xs text-[color:var(--muted)] font-bold border-b border-slate-100 bg-slate-50/20">
                  <th className="p-4 font-semibold">Teammate Info</th>
                  <th className="p-4 font-semibold">Assigned Tags</th>
                  <th className="p-4 font-semibold">Role</th>
                  <th className="p-4 font-semibold">Live Load</th>
                  <th className="p-4 font-semibold">Status</th>
                  <th className="p-4 font-semibold">Password Access</th>
                  <th className="p-4 font-semibold text-right pr-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 text-xs">
                {agents.map((agent) => (
                  <tr
                    key={agent.id}
                    className="hover:bg-slate-50/40 transition"
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 font-bold text-sm border border-slate-200/50">
                          {agent.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-slate-800 text-sm">
                            {agent.name}
                          </p>
                          <p className="text-[10px] text-slate-400 font-medium mt-0.5 flex items-center gap-1">
                            <Mail size={10} />
                            <span>{agent.email}</span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap gap-1">
                        {getAgentTags(agent.id).map((tag) => (
                          <span
                            key={tag.id}
                            className="inline-flex items-center rounded-full bg-blue-50 border border-blue-100 px-2 py-0.5 text-[9px] font-bold text-blue-700 capitalize"
                          >
                            {tag.name}
                          </span>
                        ))}
                        {getAgentTags(agent.id).length === 0 && (
                          <span className="text-[10px] text-slate-400 italic">
                            No tags
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4 font-semibold text-slate-700 capitalize">
                      <span className="flex items-center gap-1.5">
                        <Shield size={12} className="text-slate-400" />
                        <span>{agent.role}</span>
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <MessageSquare size={13} className="text-slate-400" />
                        <span className="font-semibold text-slate-700">
                          {agent.activeChats} / {agent.maxChats}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          chats
                        </span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                          agent.status === "active"
                            ? "bg-[#EAF2FE] text-[#125EF2] border-[#CFE0FD]"
                            : agent.status === "away"
                              ? "bg-amber-50 text-amber-700 border-amber-100"
                              : "bg-slate-50 text-slate-500 border-slate-150"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            agent.status === "active"
                              ? "bg-[#125EF2]"
                              : agent.status === "away"
                                ? "bg-amber-500"
                                : "bg-slate-400"
                          }`}
                        />
                        <span className="capitalize">{agent.status}</span>
                      </span>
                    </td>
                    <td className="p-4">
                      {agent.isOwner ? (
                        <span className="text-[10px] text-slate-400 italic">
                          —
                        </span>
                      ) : (
                        <div className="flex flex-col gap-1.5 items-start">
                          {agent.passwordChangeRequested && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                <KeyRound size={10} />
                                <span>Change requested</span>
                              </span>
                              <button
                                type="button"
                                disabled={
                                  passwordActionLoading[`pwd-${agent.id}`]
                                }
                                onClick={() =>
                                  handleApprovePasswordChange(agent)
                                }
                                className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={
                                  passwordActionLoading[`pwd-${agent.id}`]
                                }
                                onClick={() =>
                                  handleRejectPasswordChange(agent)
                                }
                                className="px-2 py-0.5 rounded-md bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-600 hover:text-rose-600 text-[10px] font-semibold transition disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </div>
                          )}

                          {!agent.passwordChangeRequested &&
                            agent.canChangePassword && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <Check size={10} />
                                <span>Change approved</span>
                              </span>
                            )}

                          {agent.forgotPasswordRequested && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                <Mail size={10} />
                                <span>Reset requested</span>
                              </span>
                              <button
                                type="button"
                                disabled={
                                  passwordActionLoading[`forgot-${agent.id}`]
                                }
                                onClick={() =>
                                  handleApproveForgotPassword(agent)
                                }
                                className="px-2 py-0.5 rounded-md bg-[#125EF2] hover:bg-[#0E4CC5] text-white text-[10px] font-bold transition disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={
                                  passwordActionLoading[`forgot-${agent.id}`]
                                }
                                onClick={() =>
                                  handleRejectForgotPassword(agent)
                                }
                                className="px-2 py-0.5 rounded-md bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-600 hover:text-rose-600 text-[10px] font-semibold transition disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </div>
                          )}

                          {!agent.forgotPasswordRequested &&
                            (agent.forgotPasswordEmailError ||
                              resetLinksByUser[agent.id]) && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                  <AlertCircle size={10} />
                                  <span>Email failed</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyResetLink(agent)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[10px] font-bold transition"
                                >
                                  <Copy size={10} />
                                  <span>Copy reset link</span>
                                </button>
                              </div>
                            )}

                          {!agent.forgotPasswordRequested &&
                            !agent.forgotPasswordEmailError &&
                            agent.forgotPasswordEmailSentAt && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <Check size={10} />
                                <span>
                                  Email sent ·{" "}
                                  {formatShortTime(
                                    agent.forgotPasswordEmailSentAt,
                                  )}
                                </span>
                              </span>
                            )}

                          {!agent.passwordChangeRequested &&
                            !agent.canChangePassword &&
                            !agent.forgotPasswordRequested &&
                            !agent.forgotPasswordEmailError &&
                            !agent.forgotPasswordEmailSentAt &&
                            !resetLinksByUser[agent.id] && (
                              <span className="text-[10px] text-slate-400 italic">
                                No requests
                              </span>
                            )}
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-right pr-6">
                      {/* Don't allow editing or deleting the owner admin block */}
                      {!agent.isOwner ? (
                        <div className="inline-flex gap-2">
                          <button
                            onClick={() =>
                              handleToggleActivation(
                                agent.id,
                                agent.isActive,
                                agent.name,
                              )
                            }
                            className={`px-2 py-1 rounded-lg border text-[10px] font-semibold transition ${
                              agent.isActive
                                ? "bg-white hover:bg-amber-50 border-gray-200 text-amber-600 hover:border-amber-200"
                                : "bg-white hover:bg-[#EAF2FE] border-gray-200 text-[#125EF2] hover:border-[#CFE0FD]"
                            }`}
                          >
                            {agent.isActive ? "Deactivate" : "Reactivate"}
                          </button>

                          <button
                            onClick={() => {
                              setEditingAgent(agent);
                              editForm.reset({
                                name: agent.name,
                                email: agent.email,
                              });
                              setShowEditModal(true);
                            }}
                            className="text-slate-400 hover:text-[#125EF2] p-1.5 rounded-lg hover:bg-[#EAF2FE] border border-transparent hover:border-[#125EF2] transition"
                            title="Edit Agent Details"
                          >
                            <Edit2 size={13} />
                          </button>

                          <button
                            onClick={() => openDeleteModal(agent)}
                            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 border border-transparent hover:border-rose-150 transition"
                            title="Delete Agent"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-semibold italic">
                          Account Owner
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* ── Invite Agent Modal ── */}
      {showInviteModal &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-150">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-800">
                  Invite New Agent
                </h2>
                <button
                  onClick={() => setShowInviteModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-50 transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Form */}
              <form onSubmit={inviteForm.onSubmit} className="p-6 space-y-4">
                {inviteForm.generalError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-650 font-semibold flex items-center gap-1.5">
                    <AlertCircle size={14} />
                    <span>{inviteForm.generalError}</span>
                  </div>
                )}

                <div>
                  <label className="label text-xs">Full Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. Sarah Connor"
                    className={`input text-xs ${inviteForm.formState.errors.name ? "border-red-500" : ""}`}
                    {...inviteForm.register("name")}
                  />
                  <FormError
                    message={inviteForm.formState.errors.name?.message}
                  />
                </div>

                <div>
                  <label className="label text-xs">Email Address *</label>
                  <input
                    type="email"
                    placeholder="e.g. sarah@company.com"
                    className={`input text-xs ${inviteForm.formState.errors.email ? "border-red-500" : ""}`}
                    {...inviteForm.register("email")}
                  />
                  <FormError
                    message={inviteForm.formState.errors.email?.message}
                  />
                </div>

                <div>
                  <label className="label text-xs">Password *</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    className={`input text-xs ${inviteForm.formState.errors.password ? "border-red-500" : ""}`}
                    {...inviteForm.register("password")}
                  />
                  <FormError
                    message={inviteForm.formState.errors.password?.message}
                  />
                </div>

                <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowInviteModal(false)}
                    className="btn-secondary py-2 px-3 text-[11px] font-semibold"
                    disabled={inviteForm.formState.isSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary py-2 px-4 text-[11px] font-bold"
                    disabled={inviteForm.formState.isSubmitting}
                  >
                    {inviteForm.formState.isSubmitting
                      ? "Creating..."
                      : "Send Invitation"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* ── Edit Agent Modal ── */}
      {showEditModal &&
        editingAgent &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-150">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-800">
                  Edit Agent Details
                </h2>
                <button
                  onClick={() => setShowEditModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-50 transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Form */}
              <form onSubmit={editForm.onSubmit} className="p-6 space-y-4">
                {editForm.generalError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-650 font-semibold flex items-center gap-1.5">
                    <AlertCircle size={14} />
                    <span>{editForm.generalError}</span>
                  </div>
                )}

                <div>
                  <label className="label text-xs">Full Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. Sarah Connor"
                    className={`input text-xs ${editForm.formState.errors.name ? "border-red-500" : ""}`}
                    {...editForm.register("name")}
                  />
                  <FormError
                    message={editForm.formState.errors.name?.message}
                  />
                </div>

                <div>
                  <label className="label text-xs">Email Address *</label>
                  <input
                    type="email"
                    placeholder="e.g. sarah@company.com"
                    className={`input text-xs ${editForm.formState.errors.email ? "border-red-500" : ""}`}
                    {...editForm.register("email")}
                  />
                  <FormError
                    message={editForm.formState.errors.email?.message}
                  />
                </div>

                {/* Tag Assignments checklist */}
                {!editingAgent.isOwner && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label className="label text-[10px] uppercase font-bold text-slate-450">
                      Routing Tag Assignments
                    </label>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {systemTags.map((tag) => {
                        const isAssigned =
                          tag.userTags &&
                          tag.userTags.some(
                            (ut) => ut.userId === editingAgent.id,
                          );
                        return (
                          <label
                            key={tag.id}
                            className="flex items-center gap-2 px-3 py-2 bg-slate-50 hover:bg-slate-100/70 border border-slate-150/50 rounded-xl cursor-pointer transition text-xs font-semibold text-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={isAssigned}
                              onChange={async (e) => {
                                setModalError("");
                                const checked = e.target.checked;
                                let res;
                                if (checked) {
                                  res = await assignUserToTag(
                                    tag.id,
                                    editingAgent.id,
                                  );
                                } else {
                                  res = await removeUserFromTag(
                                    tag.id,
                                    editingAgent.id,
                                  );
                                }
                                if (res.success) {
                                  fetchTagsList();
                                } else {
                                  setModalError(res.message);
                                }
                              }}
                              className="rounded border-slate-350 text-[#125EF2] focus:ring-[#125EF2] cursor-pointer"
                            />
                            <span className="flex-1">{tag.name}</span>
                            <span className="text-[10px] text-slate-400 font-bold">
                              Priority {tag.priority}
                            </span>
                          </label>
                        );
                      })}
                      {systemTags.length === 0 && (
                        <p className="text-[10px] text-slate-400 italic">
                          No tags configured in settings.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowEditModal(false)}
                    className="btn-secondary py-2 px-3 text-[11px] font-semibold"
                    disabled={editForm.formState.isSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary py-2 px-4 text-[11px] font-bold"
                    disabled={editForm.formState.isSubmitting}
                  >
                    {editForm.formState.isSubmitting
                      ? "Saving..."
                      : "Save Changes"}
                  </button>
                </div>
                           </form>
            </div>
          </div>,
          document.body,
        )}

      {/* ── Compact Delete & Reassign Modal ── */}
      {showDeleteModal &&
        deletingAgent &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-rose-600">
                  <AlertTriangle size={16} />
                  <h3 className="text-sm font-bold text-slate-800">
                    Delete Agent
                  </h3>
                </div>
                <button
                  onClick={() => {
                    if (!deleteLoading) {
                      setShowDeleteModal(false);
                      setDeletingAgent(null);
                    }
                  }}
                  disabled={deleteLoading}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50 transition disabled:opacity-50"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-700 leading-relaxed">
                  Are you sure you want to permanently delete{" "}
                  <strong className="text-slate-900">{deletingAgent.name}</strong>?
                </p>

                {/* Contact Count Display */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/70 text-slate-600 leading-relaxed">
                  There are{" "}
                  <strong className="text-[#125EF2]">
                    {deletingAgent.assignedContactCount}
                  </strong>{" "}
                  contacts assigned under this agent.
                </div>

                {/* Reassignment options if other active agents exist */}
                {agents.filter((a) => !a.isOwner && a.isActive && a.id !== deletingAgent.id).length > 0 ? (
                  <div className="space-y-2 pt-1">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wide block">
                      Reassign Contacts
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                      <input
                        type="radio"
                        name="reassignOption"
                        value="reassign"
                        checked={reassignOption === "reassign"}
                        onChange={() => setReassignOption("reassign")}
                        className="text-[#125EF2] focus:ring-[#125EF2]"
                      />
                      <span>Reassign to another agent</span>
                    </label>

                    {reassignOption === "reassign" && (
                      <select
                        value={selectedTargetAgentId}
                        onChange={(e) => setSelectedTargetAgentId(e.target.value)}
                        className="input text-xs bg-white font-medium w-full mt-1"
                      >
                        {agents
                          .filter(
                            (a) => !a.isOwner && a.isActive && a.id !== deletingAgent.id,
                          )
                          .map((agent) => (
                            <option key={agent.id} value={agent.id}>
                              {agent.name} ({agent.email})
                            </option>
                          ))}
                      </select>
                    )}

                    <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700 pt-1">
                      <input
                        type="radio"
                        name="reassignOption"
                        value="unassign"
                        checked={reassignOption === "unassign"}
                        onChange={() => setReassignOption("unassign")}
                        className="text-[#125EF2] focus:ring-[#125EF2]"
                      />
                      <span>Leave contacts unassigned</span>
                    </label>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 italic">
                    No other active agents available. Contacts will be moved to unassigned.
                  </p>
                )}

                {/* Footer Buttons */}
                <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteModal(false);
                      setDeletingAgent(null);
                    }}
                    disabled={deleteLoading}
                    className="btn-secondary py-1.5 px-3 text-xs font-semibold disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={
                      deleteLoading ||
                      (reassignOption === "reassign" &&
                        agents.filter((a) => !a.isOwner && a.isActive && a.id !== deletingAgent.id).length > 0 &&
                        !selectedTargetAgentId)
                    }
                    className="py-1.5 px-3.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
                  >
                    {deleteLoading ? (
                      <>
                        <RefreshCw size={12} className="animate-spin" />
                        <span>Deleting...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 size={12} />
                        <span>Delete</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

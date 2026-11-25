// backend/src/lib/access/access.audit.js (do not remove this comment)

import { createAuditLog } from "../../modules/audit/audit.service.js";
import { SYSTEM_ACTOR } from "./access.constants.js";

// actor: { id, type, name, email }. Defaults to the SYSTEM actor.
// Written outside any caller transaction on purpose: an audit failure must
// never roll back or block the state change it describes.
export function auditEvent({
  actor = SYSTEM_ACTOR,
  action,
  module = "SYSTEM",
  description,
  tenantId = null,
  targetId = null,
  targetType = null,
  targetName = null,
  ipAddress = null,
  userAgent = null,
  metadata = null,
}) {
  return createAuditLog({
    actorId: actor.id ? String(actor.id) : SYSTEM_ACTOR.id,
    actorType: actor.type || SYSTEM_ACTOR.type,
    actorName: actor.name || SYSTEM_ACTOR.name,
    actorEmail: actor.email || SYSTEM_ACTOR.email,
    action,
    module,
    description,
    targetId: targetId ? String(targetId) : null,
    targetType,
    targetName,
    ipAddress,
    userAgent,
    metadata,
    tenantId,
  });
}

export const auditSystem = (params) =>
  auditEvent({ ...params, actor: SYSTEM_ACTOR });
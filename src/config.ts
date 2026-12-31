export const UIPATH_CONFIG = {
  baseUrl: 'https://cloud.uipath.com',
  // Must be the org's URL name (the segment after cloud.uipath.com/ in your browser), NOT the display name.
  orgName: import.meta.env.VITE_UIPATH_ORG ?? '',
  tenantName: import.meta.env.VITE_UIPATH_TENANT ?? '',
  clientId: import.meta.env.VITE_UIPATH_CLIENT_ID ?? '',
  // Must exactly match a redirect URI registered on the (non-confidential) External App.
  redirectUri:
    (import.meta.env.VITE_UIPATH_REDIRECT_URI as string | undefined) ??
    // "http://localhost:5173" (no trailing slash) when served from the root — the usual registration.
    window.location.origin + (window.location.pathname === '/' ? '' : window.location.pathname),
  scope:
    (import.meta.env.VITE_UIPATH_SCOPE as string | undefined) ??
    'DataFabric.Data.Read DataFabric.Data.Write DataFabric.Schema.Read',
};

export const TICKETS_ENTITY_ID = import.meta.env.VITE_UIPATH_ENTITY_ID ?? '';

/**
 * Column → candidate field names (first match, case-insensitive, wins).
 * Adjust these if your Tickets entity uses different field names.
 */
export const FIELD_MAP = {
  subject: ['subject', 'title', 'ticketSubject', 'summary', 'name'],
  assignee: ['assignee', 'assignedTo', 'assigned_to', 'owner', 'agent'],
  status: ['status', 'state', 'ticketStatus'],
  priority: ['priority', 'severity', 'urgency'],
  category: ['category', 'type', 'ticketType', 'topic'],
  created: ['CreateTime', 'createdAt', 'createdOn', 'created', 'createTime', 'openedAt'],
  originalCreated: ['OriginalCreatedTime', 'originalCreatedTime', 'startedAt', 'openedAt', 'created', 'CreateTime'],
  reasonForDelay: ['ReasonForDelay', 'reasonForDelay', 'delayReason', 'blockedReason'],
  resolutionMinutes: ['ResolutionMinutes', 'resolutionMinutes', 'resolutionMinutes', 'resolutionTimeMinutes'],
} as const;

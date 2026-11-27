export interface CorrespondencePerson {
  _id?: string;
  first_name?: string;
  last_name?: string;
  position?: string;
}

export interface CorrespondenceUnit {
  _id?: string;
  name?: string;
}

export interface CorrespondenceFile {
  _id?: string;
  name?: string;
  mimeType?: string;
  size?: number;
  type?: string;
  alt_text?: string;
}

export interface CorrespondenceTag {
  _id?: string;
  name?: string;
}

export interface CorrespondenceExternalParty {
  name?: string;
  organizationName?: string;
  address?: string;
  phone?: string;
  email?: string;
  referenceNumber?: string;
}

export interface CorrespondenceSender {
  kind?: string;
  unitId?: string;
  userId?: string;
  external?: CorrespondenceExternalParty;
}

export interface CorrespondenceRecipient {
  kind?: string;
  unitId?: string;
  userId?: string;
  external?: CorrespondenceExternalParty;
  readAt?: string;
}

export interface CorrespondenceAISuggestion {
  classifiedCategoryId?: string;
  suggestedType?: string;
  suggestedPriority?: string;
  suggestedConfidentiality?: string;
  suggestedUnitId?: string;
  suggestedUserIds?: string[];
  confidence?: number;
  summary?: string;
  keywords?: string[];
  entities?: { type?: string; value?: string }[];
  provider?: string;
  processedAt?: string;
}

export interface CorrespondenceDocument {
  _id: string;
  number?: string;
  referenceNumber?: string;
  direction?: string;
  type?: string;
  status?: string;
  priority?: string;
  confidentiality?: string;
  subject?: string;
  summary?: string;
  content?: string;
  language?: string;
  keywords?: string[];
  sender?: CorrespondenceSender;
  recipients?: CorrespondenceRecipient[];
  registeredAt?: string;
  sentAt?: string;
  receivedAt?: string;
  dueDate?: string;
  completedAt?: string;
  archivedAt?: string;
  threadKey?: string;
  ai?: CorrespondenceAISuggestion;
  lastActionAt?: string;
  createdAt?: string;
  updatedAt?: string;
  organization?: { _id?: string; name?: string };
  createdBy?: CorrespondencePerson;
  senderUnit?: CorrespondenceUnit;
  ownerUnit?: CorrespondenceUnit;
  assignedTo?: CorrespondencePerson;
  category?: { _id?: string; name?: string };
  template?: { _id?: string; name?: string };
  replyTo?: { _id?: string; number?: string; subject?: string };
  attachments?: CorrespondenceFile[];
  tags?: CorrespondenceTag[];
  readByUsers?: { _id?: string }[];
}

export interface CorrespondenceHistoryEntry {
  action?: string;
  performed?: {
    by?: string;
    name?: string;
    at?: string;
    role?: { id?: string; name?: string; scopeType?: string; scopeId?: string };
  };
  unit?: CorrespondenceUnit;
  details?: Record<string, unknown>;
}

export interface CorrespondenceRoutingEntry {
  _id?: string;
  action?: string;
  status?: string;
  sequence?: number;
  instruction?: string;
  dueDate?: string;
  isUrgent?: boolean;
  isBlocking?: boolean;
  readAt?: string;
  decidedAt?: string;
  completedAt?: string;
  comment?: string;
  createdAt?: string;
  fromUnit?: CorrespondenceUnit;
  fromUser?: CorrespondencePerson;
  toUnit?: CorrespondenceUnit;
  toUser?: CorrespondencePerson;
}

export interface CorrespondenceSignatureEntry {
  _id?: string;
  role?: string;
  status?: string;
  order?: number;
  comment?: string;
  signedAt?: string;
  createdAt?: string;
  user?: CorrespondencePerson;
  unit?: CorrespondenceUnit;
}

export interface CorrespondenceLinkEntry {
  _id?: string;
  entityType?: string;
  entityId?: string;
  relation?: string;
  autoCreated?: boolean;
  note?: string;
  createdAt?: string;
}

export interface CorrespondenceNotificationEntry {
  _id?: string;
  channel?: string;
  status?: string;
  title?: string;
  body?: string;
  readAt?: string;
  createdAt?: string;
}

export interface CorrespondenceTimeline {
  correspondence?: CorrespondenceDocument;
  history?: CorrespondenceHistoryEntry[];
  routings?: CorrespondenceRoutingEntry[];
  signatures?: CorrespondenceSignatureEntry[];
  links?: CorrespondenceLinkEntry[];
  notifications?: CorrespondenceNotificationEntry[];
}

export function personDisplayName(person?: CorrespondencePerson): string {
  const name = [person?.first_name, person?.last_name].filter(Boolean).join(" ").trim();
  return name || "کاربر";
}

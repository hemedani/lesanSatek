/**
 * Correspondence — Core office automation document.
 *
 * Represents a single incoming, outgoing, or internal letter/document. Sender,
 * recipients, AI enrichment, and history are embedded snapshots so the document
 * keeps its original values even if the referenced units/users change later.
 * Routings, signatures, links, and notifications are separate models that
 * declare their reverse relations on this collection automatically.
 *
 * Pure fields: number, referenceNumber, direction, type, status, priority,
 *   confidentiality, subject, summary, content, language, keywords, sender,
 *   recipients, registeredAt, sentAt, receivedAt, dueDate, completedAt,
 *   archivedAt, threadKey, ai, history, lastActionAt
 * Relations: organization (Organization), createdBy (User), senderUnit (Unit),
 *   ownerUnit (Unit), assignedTo (User), category (CorrespondenceCategory),
 *   template (CorrespondenceTemplate), replyTo (Correspondence),
 *   attachments (File[]), tags (Tag[]), readByUsers (User[]), readByUnits (Unit[])
 */
import { coreApp } from "../mod.ts";
import {
  any,
  array,
  coerce,
  date,
  defaulted,
  number,
  object,
  optional,
  type RelationDataType,
  type RelationSortOrderType,
  string,
} from "lesan";
import { createUpdateAt } from "@lib";
import {
  correspondence_excludes,
  correspondenceCategory_excludes,
  correspondenceTemplate_excludes,
  file_excludes,
  organization_excludes,
  unit_excludes,
  user_excludes,
} from "./excludes.ts";
import {
  correspondence_confidentiality_array,
  correspondence_confidentiality_emums,
  correspondence_direction_array,
  correspondence_direction_emums,
  correspondence_priority_array,
  correspondence_priority_emums,
  correspondence_status_array,
  correspondence_status_emums,
  correspondence_type_array,
  correspondence_type_emums,
  party_kind_array,
  party_kind_emums,
  recipient_kind_array,
  recipient_kind_emums,
} from "./correspondenceConstants.ts";

export const correspondence_pure = {
  number: optional(string()),
  referenceNumber: optional(string()),
  direction: coerce(
    correspondence_direction_emums,
    string(),
    (value) => value as typeof correspondence_direction_array[number],
  ),
  type: defaulted(
    coerce(
      correspondence_type_emums,
      string(),
      (value) => value as typeof correspondence_type_array[number],
    ),
    "letter",
  ),
  status: defaulted(
    coerce(
      correspondence_status_emums,
      string(),
      (value) => value as typeof correspondence_status_array[number],
    ),
    "Draft",
  ),
  priority: defaulted(
    coerce(
      correspondence_priority_emums,
      string(),
      (value) => value as typeof correspondence_priority_array[number],
    ),
    "Normal",
  ),
  confidentiality: defaulted(
    coerce(
      correspondence_confidentiality_emums,
      string(),
      (value) => value as typeof correspondence_confidentiality_array[number],
    ),
    "Internal",
  ),
  subject: string(),
  summary: optional(string()),
  content: optional(string()),
  language: defaulted(string(), "fa"),
  keywords: defaulted(array(string()), []),
  sender: object({
    kind: defaulted(
      coerce(
        party_kind_emums,
        string(),
        (value) => value as typeof party_kind_array[number],
      ),
      "internal",
    ),
    unitId: optional(string()),
    userId: optional(string()),
    external: optional(object({
      name: optional(string()),
      organizationName: optional(string()),
      address: optional(string()),
      phone: optional(string()),
      email: optional(string()),
      referenceNumber: optional(string()),
    })),
  }),
  recipients: defaulted(
    array(object({
      kind: defaulted(
        coerce(
          recipient_kind_emums,
          string(),
          (value) => value as typeof recipient_kind_array[number],
        ),
        "to",
      ),
      unitId: optional(string()),
      userId: optional(string()),
      external: optional(object({
        name: optional(string()),
        organizationName: optional(string()),
        address: optional(string()),
        phone: optional(string()),
        email: optional(string()),
      })),
      readAt: optional(coerce(date(), string(), (value) => new Date(value))),
    })),
    [],
  ),
  registeredAt: optional(coerce(date(), string(), (value) => new Date(value))),
  sentAt: optional(coerce(date(), string(), (value) => new Date(value))),
  receivedAt: optional(coerce(date(), string(), (value) => new Date(value))),
  dueDate: optional(coerce(date(), string(), (value) => new Date(value))),
  completedAt: optional(coerce(date(), string(), (value) => new Date(value))),
  archivedAt: optional(coerce(date(), string(), (value) => new Date(value))),
  threadKey: optional(string()),
  ai: optional(object({
    classifiedCategoryId: optional(string()),
    suggestedType: optional(string()),
    suggestedPriority: optional(string()),
    suggestedConfidentiality: optional(string()),
    suggestedUnitId: optional(string()),
    suggestedUserIds: defaulted(array(string()), []),
    confidence: optional(number()),
    summary: optional(string()),
    keywords: defaulted(array(string()), []),
    entities: defaulted(
      array(object({ type: string(), value: string() })),
      [],
    ),
    provider: optional(string()),
    processedAt: optional(coerce(date(), string(), (value) => new Date(value))),
  })),
  history: defaulted(
    array(object({
      action: string(),
      performed: object({
        by: string(),
        name: string(),
        at: coerce(date(), string(), (value) => new Date(value)),
        role: object({
          id: string(),
          name: string(),
          scopeType: optional(string()),
          scopeId: optional(string()),
        }),
      }),
      unit: optional(object({ _id: string(), name: string() })),
      // An open JSON bag. `object({})` declares a struct with *no* fields, so
      // Lesan builds the pure projection as `details: {}`, which MongoDB rejects
      // («An empty sub-projection is not a valid value») on every
      // `findOneAndUpdate`. It also blocks `get: { details: 1 }`.
      details: optional(any()),
    })),
    [],
  ),
  lastActionAt: optional(coerce(date(), string(), (value) => new Date(value))),
  ...createUpdateAt,
};

export const correspondence_relations = {
  organization: {
    schemaName: "organization",
    type: "single" as RelationDataType,
    optional: false,
    excludes: organization_excludes,
    relatedRelations: {
      correspondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  createdBy: {
    schemaName: "user",
    type: "single" as RelationDataType,
    optional: false,
    excludes: user_excludes,
    relatedRelations: {
      createdCorrespondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  senderUnit: {
    schemaName: "unit",
    type: "single" as RelationDataType,
    optional: true,
    excludes: unit_excludes,
    relatedRelations: {
      sentCorrespondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  ownerUnit: {
    schemaName: "unit",
    type: "single" as RelationDataType,
    optional: true,
    excludes: unit_excludes,
    relatedRelations: {
      ownedCorrespondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  assignedTo: {
    schemaName: "user",
    type: "single" as RelationDataType,
    optional: true,
    excludes: user_excludes,
    relatedRelations: {
      assignedCorrespondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  category: {
    schemaName: "correspondenceCategory",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondenceCategory_excludes,
    relatedRelations: {
      correspondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  template: {
    schemaName: "correspondenceTemplate",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondenceTemplate_excludes,
    relatedRelations: {
      correspondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  replyTo: {
    schemaName: "correspondence",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondence_excludes,
    relatedRelations: {
      replies: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  attachments: {
    schemaName: "file",
    type: "multiple" as RelationDataType,
    optional: true,
    excludes: file_excludes,
    limit: 50,
    sort: {
      field: "_id",
      order: "desc" as RelationSortOrderType,
    },
    relatedRelations: {},
  },
  tags: {
    schemaName: "tag",
    type: "multiple" as RelationDataType,
    optional: true,
    limit: 50,
    sort: {
      field: "_id",
      order: "desc" as RelationSortOrderType,
    },
    relatedRelations: {},
  },
  readByUsers: {
    schemaName: "user",
    type: "multiple" as RelationDataType,
    optional: true,
    excludes: user_excludes,
    limit: 50,
    sort: {
      field: "_id",
      order: "desc" as RelationSortOrderType,
    },
    relatedRelations: {
      readCorrespondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  readByUnits: {
    schemaName: "unit",
    type: "multiple" as RelationDataType,
    optional: true,
    excludes: unit_excludes,
    limit: 50,
    sort: {
      field: "_id",
      order: "desc" as RelationSortOrderType,
    },
    relatedRelations: {
      readCorrespondences: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
};

export const correspondences = () =>
  coreApp.odm.newModel(
    "correspondence",
    correspondence_pure,
    correspondence_relations,
  );

type CorrespondenceCollection = ReturnType<
  typeof coreApp.odm.getCollection
>;

const createIndexSafe = async (
  collection: CorrespondenceCollection,
  spec: Parameters<CorrespondenceCollection["createIndex"]>[0],
  options?: Parameters<CorrespondenceCollection["createIndex"]>[1],
) => {
  try {
    await collection.createIndex(spec, options);
  } catch (error) {
    console.error(
      "Correspondence index already exists or creation failed:",
      (error as Error).message,
    );
  }
};

export const createCorrespondenceIndexes = async () => {
  const correspondenceCollection = coreApp.odm.getCollection("correspondence");
  const routingCollection = coreApp.odm.getCollection("correspondenceRouting");
  const signatureCollection = coreApp.odm.getCollection(
    "correspondenceSignature",
  );
  const templateCollection = coreApp.odm.getCollection(
    "correspondenceTemplate",
  );
  const categoryCollection = coreApp.odm.getCollection(
    "correspondenceCategory",
  );
  const ruleCollection = coreApp.odm.getCollection("correspondenceRule");
  const linkCollection = coreApp.odm.getCollection("correspondenceLink");
  const notificationCollection = coreApp.odm.getCollection(
    "correspondenceNotification",
  );
  const sequenceCollection = coreApp.odm.getCollection(
    "correspondenceSequence",
  );

  await createIndexSafe(correspondenceCollection, {
    "organization._id": 1,
    status: 1,
    createdAt: 1,
  });
  await createIndexSafe(correspondenceCollection, {
    "organization._id": 1,
    direction: 1,
    status: 1,
  });
  await createIndexSafe(correspondenceCollection, {
    "ownerUnit._id": 1,
    status: 1,
  });
  await createIndexSafe(correspondenceCollection, {
    "assignedTo._id": 1,
    status: 1,
  });
  await createIndexSafe(correspondenceCollection, { "senderUnit._id": 1 });
  await createIndexSafe(correspondenceCollection, { threadKey: 1 });
  await createIndexSafe(correspondenceCollection, { referenceNumber: 1 });
  await createIndexSafe(
    correspondenceCollection,
    {
      number: "text",
      referenceNumber: "text",
      subject: "text",
      summary: "text",
      content: "text",
      keywords: "text",
    },
    {
      // An explicit name keeps the call idempotent: MongoDB allows only one
      // text index per collection, so a differently-named index makes every
      // boot fail with "Index already exists with a different name" and the
      // search silently keeps using the stale one.
      name: "correspondence_text",
      // The model stores a human-facing `language` field (default "fa"), so the
      // text index must not treat it as MongoDB's language override.
      language_override: "searchLanguage",
      default_language: "none",
    },
  );
  await createIndexSafe(
    correspondenceCollection,
    { "organization._id": 1, number: 1 },
    {
      unique: true,
      partialFilterExpression: { number: { $exists: true } },
    },
  );

  await createIndexSafe(routingCollection, {
    "correspondence._id": 1,
    status: 1,
  });
  await createIndexSafe(routingCollection, {
    "toUser._id": 1,
    status: 1,
    dueDate: 1,
  });
  await createIndexSafe(routingCollection, {
    "toUnit._id": 1,
    status: 1,
    dueDate: 1,
  });

  await createIndexSafe(signatureCollection, {
    "correspondence._id": 1,
    order: 1,
  });

  await createIndexSafe(templateCollection, {
    "organization._id": 1,
    isActive: 1,
  });

  await createIndexSafe(categoryCollection, {
    "organization._id": 1,
    isActive: 1,
  });

  await createIndexSafe(ruleCollection, {
    "organization._id": 1,
    trigger: 1,
    priority: 1,
  });

  await createIndexSafe(linkCollection, {
    "correspondence._id": 1,
    entityType: 1,
    entityId: 1,
  });

  await createIndexSafe(notificationCollection, {
    "user._id": 1,
    readAt: 1,
    createdAt: -1,
  });
  await createIndexSafe(
    notificationCollection,
    { dedupeKey: 1 },
    { unique: true, sparse: true },
  );

  const retentionDays = Number(
    Deno.env.get("CORRESPONDENCE_NOTIFICATION_RETENTION_DAYS") ?? "",
  );
  if (Number.isFinite(retentionDays) && retentionDays > 0) {
    await createIndexSafe(
      notificationCollection,
      { createdAt: 1 },
      { expireAfterSeconds: retentionDays * 86400 },
    );
  }

  await createIndexSafe(
    sequenceCollection,
    { "organization._id": 1, key: 1 },
    { unique: true },
  );
};

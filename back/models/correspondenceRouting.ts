/**
 * CorrespondenceRouting — Referral/review/approval routing for a correspondence.
 *
 * Each routing moves a correspondence from a source unit/user to a target
 * unit/user with a specific action (refer, review, approve, sign, ...). Routings
 * form a tree via parentRouting/childRoutings and track their own status,
 * urgency, blocking flag, and decision metadata.
 *
 * Pure fields: action, status, sequence, instruction, dueDate, isUrgent,
 *   isBlocking, readAt, decidedAt, completedAt, comment, metadata
 * Relations: correspondence (Correspondence), fromUnit (Unit), fromUser (User),
 *   toUnit (Unit), toUser (User), parentRouting (CorrespondenceRouting),
 *   attachments (File[])
 */
import { coreApp } from "../mod.ts";
import {
  any,
  boolean,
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
  correspondenceRouting_excludes,
  file_excludes,
  unit_excludes,
  user_excludes,
} from "./excludes.ts";
import {
  routing_action_array,
  routing_action_emums,
  routing_status_array,
  routing_status_emums,
} from "./correspondenceConstants.ts";

export const correspondenceRouting_pure = {
  action: coerce(
    routing_action_emums,
    string(),
    (value) => value as typeof routing_action_array[number],
  ),
  status: defaulted(
    coerce(
      routing_status_emums,
      string(),
      (value) => value as typeof routing_status_array[number],
    ),
    "pending",
  ),
  sequence: defaulted(number(), 1),
  instruction: optional(string()),
  dueDate: optional(coerce(date(), string(), (value) => new Date(value))),
  isUrgent: defaulted(boolean(), false),
  isBlocking: defaulted(boolean(), true),
  readAt: optional(coerce(date(), string(), (value) => new Date(value))),
  decidedAt: optional(coerce(date(), string(), (value) => new Date(value))),
  completedAt: optional(coerce(date(), string(), (value) => new Date(value))),
  comment: optional(string()),
  // An open JSON bag. `object({})` declares a struct with *no* fields, so
  // Lesan builds the pure projection as `metadata: {}`, which MongoDB rejects
  // («An empty sub-projection is not a valid value») on every
  // `findOneAndUpdate`. It also blocks `get: { metadata: 1 }`.
  metadata: optional(any()),
  ...createUpdateAt,
};

export const correspondenceRouting_relations = {
  correspondence: {
    schemaName: "correspondence",
    type: "single" as RelationDataType,
    optional: false,
    excludes: correspondence_excludes,
    relatedRelations: {
      routings: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  fromUnit: {
    schemaName: "unit",
    type: "single" as RelationDataType,
    optional: false,
    excludes: unit_excludes,
    relatedRelations: {
      outgoingRoutings: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  fromUser: {
    schemaName: "user",
    type: "single" as RelationDataType,
    optional: false,
    excludes: user_excludes,
    relatedRelations: {
      sentRoutings: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  toUnit: {
    schemaName: "unit",
    type: "single" as RelationDataType,
    optional: false,
    excludes: unit_excludes,
    relatedRelations: {
      incomingRoutings: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  toUser: {
    schemaName: "user",
    type: "single" as RelationDataType,
    optional: true,
    excludes: user_excludes,
    relatedRelations: {
      assignedRoutings: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  parentRouting: {
    schemaName: "correspondenceRouting",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondenceRouting_excludes,
    relatedRelations: {
      childRoutings: {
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
};

export const correspondenceRoutings = () =>
  coreApp.odm.newModel(
    "correspondenceRouting",
    correspondenceRouting_pure,
    correspondenceRouting_relations,
  );

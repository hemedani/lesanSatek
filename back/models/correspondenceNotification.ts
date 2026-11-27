/**
 * CorrespondenceNotification — Delivered notification for a correspondence/routing.
 *
 * Supports in-app, email, and SMS channels. `dedupeKey` prevents duplicate
 * notifications from being emitted for the same event. Retention of old
 * notifications is controlled by CORRESPONDENCE_NOTIFICATION_RETENTION_DAYS
 * (TTL index created by createCorrespondenceIndexes).
 *
 * Pure fields: channel, status, title, body, payload, dedupeKey, readAt,
 *   sentAt, error
 * Relations: user (User), correspondence (Correspondence),
 *   routing (CorrespondenceRouting)
 */
import { coreApp } from "../mod.ts";
import {
  any,
  coerce,
  date,
  defaulted,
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
  user_excludes,
} from "./excludes.ts";
import {
  notification_channel_array,
  notification_channel_emums,
  notification_status_array,
  notification_status_emums,
} from "./correspondenceConstants.ts";

export const correspondenceNotification_pure = {
  channel: defaulted(
    coerce(
      notification_channel_emums,
      string(),
      (value) => value as typeof notification_channel_array[number],
    ),
    "in_app",
  ),
  status: defaulted(
    coerce(
      notification_status_emums,
      string(),
      (value) => value as typeof notification_status_array[number],
    ),
    "pending",
  ),
  title: string(),
  body: string(),
  // An open JSON bag. `object({})` declares a struct with *no* fields, so
  // Lesan builds the pure projection as `payload: {}`, which MongoDB rejects
  // («An empty sub-projection is not a valid value») on every
  // `findOneAndUpdate`. It also blocks `get: { payload: 1 }`.
  payload: optional(any()),
  dedupeKey: optional(string()),
  readAt: optional(coerce(date(), string(), (value) => new Date(value))),
  sentAt: optional(coerce(date(), string(), (value) => new Date(value))),
  error: optional(string()),
  ...createUpdateAt,
};

export const correspondenceNotification_relations = {
  user: {
    schemaName: "user",
    type: "single" as RelationDataType,
    optional: false,
    excludes: user_excludes,
    relatedRelations: {
      correspondenceNotifications: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  correspondence: {
    schemaName: "correspondence",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondence_excludes,
    relatedRelations: {
      notifications: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  routing: {
    schemaName: "correspondenceRouting",
    type: "single" as RelationDataType,
    optional: true,
    excludes: correspondenceRouting_excludes,
    relatedRelations: {
      notifications: {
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

export const correspondenceNotifications = () =>
  coreApp.odm.newModel(
    "correspondenceNotification",
    correspondenceNotification_pure,
    correspondenceNotification_relations,
  );

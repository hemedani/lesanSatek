/**
 * CorrespondenceSignature — Ordered signature/review record for a correspondence.
 *
 * Tracks who must sign (or has signed) a correspondence, in what role and order.
 *
 * Pure fields: role, status, order, comment, signedAt, signatureHash
 * Relations: correspondence (Correspondence), user (User), unit (Unit)
 */
import { coreApp } from "../mod.ts";
import {
  coerce,
  date,
  defaulted,
  number,
  optional,
  type RelationDataType,
  type RelationSortOrderType,
  string,
} from "lesan";
import { createUpdateAt } from "@lib";
import {
  correspondence_excludes,
  unit_excludes,
  user_excludes,
} from "./excludes.ts";
import {
  signature_role_array,
  signature_role_emums,
  signature_status_array,
  signature_status_emums,
} from "./correspondenceConstants.ts";

export const correspondenceSignature_pure = {
  role: coerce(
    signature_role_emums,
    string(),
    (value) => value as typeof signature_role_array[number],
  ),
  status: defaulted(
    coerce(
      signature_status_emums,
      string(),
      (value) => value as typeof signature_status_array[number],
    ),
    "pending",
  ),
  order: number(),
  comment: optional(string()),
  signedAt: optional(coerce(date(), string(), (value) => new Date(value))),
  signatureHash: optional(string()),
  ...createUpdateAt,
};

export const correspondenceSignature_relations = {
  correspondence: {
    schemaName: "correspondence",
    type: "single" as RelationDataType,
    optional: false,
    excludes: correspondence_excludes,
    relatedRelations: {
      signatures: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  user: {
    schemaName: "user",
    type: "single" as RelationDataType,
    optional: false,
    excludes: user_excludes,
    relatedRelations: {
      correspondenceSignatures: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: {
          field: "_id",
          order: "desc" as RelationSortOrderType,
        },
      },
    },
  },
  unit: {
    schemaName: "unit",
    type: "single" as RelationDataType,
    optional: true,
    excludes: unit_excludes,
    relatedRelations: {
      correspondenceSignatures: {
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

export const correspondenceSignatures = () =>
  coreApp.odm.newModel(
    "correspondenceSignature",
    correspondenceSignature_pure,
    correspondenceSignature_relations,
  );

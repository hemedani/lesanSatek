/**
 * CorrespondenceLink — Link between a correspondence and any other domain entity.
 *
 * Allows a correspondence to reference (or be created from) purchasing,
 * budgeting, accounting, warehouse, and other documents without hard coupling.
 * `snapshot` preserves the referenced entity state at link time.
 *
 * Pure fields: entityType, entityId, relation, autoCreated, note, snapshot
 * Relations: correspondence (Correspondence), createdBy (User)
 */
import { coreApp } from "../mod.ts";
import {
  any,
  boolean,
  coerce,
  defaulted,
  object,
  optional,
  type RelationDataType,
  type RelationSortOrderType,
  string,
} from "lesan";
import { createUpdateAt } from "@lib";
import { correspondence_excludes, user_excludes } from "./excludes.ts";
import {
  link_entity_type_array,
  link_entity_type_emums,
  link_relation_array,
  link_relation_emums,
} from "./correspondenceConstants.ts";

export const correspondenceLink_pure = {
  entityType: coerce(
    link_entity_type_emums,
    string(),
    (value) => value as typeof link_entity_type_array[number],
  ),
  entityId: string(),
  relation: coerce(
    link_relation_emums,
    string(),
    (value) => value as typeof link_relation_array[number],
  ),
  autoCreated: defaulted(boolean(), false),
  note: optional(string()),
  // An open JSON bag. `object({})` declares a struct with *no* fields, so
  // Lesan builds the pure projection as `snapshot: {}`, which MongoDB rejects
  // («An empty sub-projection is not a valid value») on every
  // `findOneAndUpdate`. It also blocks `get: { snapshot: 1 }`.
  snapshot: optional(any()),
  ...createUpdateAt,
};

export const correspondenceLink_relations = {
  correspondence: {
    schemaName: "correspondence",
    type: "single" as RelationDataType,
    optional: false,
    excludes: correspondence_excludes,
    relatedRelations: {
      links: {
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
      createdCorrespondenceLinks: {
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

export const correspondenceLinks = () =>
  coreApp.odm.newModel(
    "correspondenceLink",
    correspondenceLink_pure,
    correspondenceLink_relations,
  );

/**
 * CorrespondenceSequence — Per-organization, per-key atomic number sequence.
 *
 * Used to generate human-readable correspondence numbers such as
 * `<prefix>-<year>-000123`. The sequence is scoped by organization and key and
 * has a unique compound index (organization._id, key).
 *
 * Pure fields: key, prefix, year, current, padding
 * Relations: organization (Organization)
 */
import { coreApp } from "../mod.ts";
import {
  defaulted,
  number,
  type RelationDataType,
  type RelationSortOrderType,
  string,
} from "lesan";
import { createUpdateAt } from "@lib";
import { organization_excludes } from "./excludes.ts";

export const correspondenceSequence_pure = {
  key: string(),
  prefix: string(),
  year: number(),
  current: defaulted(number(), 0),
  padding: defaulted(number(), 6),
  ...createUpdateAt,
};

export const correspondenceSequence_relations = {
  organization: {
    schemaName: "organization",
    type: "single" as RelationDataType,
    optional: false,
    excludes: organization_excludes,
    relatedRelations: {
      correspondenceSequences: {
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

export const correspondenceSequences = () =>
  coreApp.odm.newModel(
    "correspondenceSequence",
    correspondenceSequence_pure,
    correspondenceSequence_relations,
  );

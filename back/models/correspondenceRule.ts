/**
 * CorrespondenceRule — Declarative automation rule for correspondences.
 *
 * A rule is evaluated on a trigger; when all conditions match, its actions run
 * in order (unless stopOnMatch short-circuits the remaining rules).
 *
 * Pure fields: name, description, isActive, priority, trigger, conditions,
 *   actions, stopOnMatch
 * Relations: organization (Organization), createdBy (User),
 *   category (CorrespondenceCategory)
 */
import { coreApp } from "../mod.ts";
import {
  any,
  array,
  boolean,
  coerce,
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
  correspondenceCategory_excludes,
  organization_excludes,
  user_excludes,
} from "./excludes.ts";
import {
  rule_action_type_array,
  rule_action_type_emums,
  rule_condition_field_array,
  rule_condition_field_emums,
  rule_condition_operator_array,
  rule_condition_operator_emums,
  rule_trigger_array,
  rule_trigger_emums,
} from "./correspondenceConstants.ts";

export const correspondenceRule_pure = {
  name: string(),
  description: optional(string()),
  isActive: defaulted(boolean(), true),
  priority: defaulted(number(), 100),
  trigger: coerce(
    rule_trigger_emums,
    string(),
    (value) => value as typeof rule_trigger_array[number],
  ),
  conditions: defaulted(
    array(object({
      field: coerce(
        rule_condition_field_emums,
        string(),
        (value) => value as typeof rule_condition_field_array[number],
      ),
      operator: coerce(
        rule_condition_operator_emums,
        string(),
        (value) => value as typeof rule_condition_operator_array[number],
      ),
      value: string(),
      valueType: string(),
    })),
    [],
  ),
  actions: defaulted(
    array(object({
      type: coerce(
        rule_action_type_emums,
        string(),
        (value) => value as typeof rule_action_type_array[number],
      ),
      // An open JSON bag. `object({})` declares a struct with *no* fields, so
      // Lesan builds the pure projection as `params: {}`, which MongoDB rejects
      // («An empty sub-projection is not a valid value») on every
      // `findOneAndUpdate`. It also blocks `get: { params: 1 }`.
      params: optional(any()),
    })),
    [],
  ),
  stopOnMatch: defaulted(boolean(), true),
  ...createUpdateAt,
};

export const correspondenceRule_relations = {
  organization: {
    schemaName: "organization",
    type: "single" as RelationDataType,
    optional: false,
    excludes: organization_excludes,
    relatedRelations: {
      correspondenceRules: {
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
      createdCorrespondenceRules: {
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
      correspondenceRules: {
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

export const correspondenceRules = () =>
  coreApp.odm.newModel(
    "correspondenceRule",
    correspondenceRule_pure,
    correspondenceRule_relations,
  );

import {
  array,
  boolean,
  enums,
  number,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import {
  rule_action_type_array,
  rule_condition_field_array,
  rule_condition_operator_array,
  rule_trigger_array,
} from "@model";
import { selectStruct } from "../../../mod.ts";

export const updateValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      name: optional(string()),
      description: optional(string()),
      isActive: optional(boolean()),
      priority: optional(number()),
      trigger: optional(enums(rule_trigger_array)),
      conditions: optional(
        array(object({
          field: enums(rule_condition_field_array),
          operator: enums(rule_condition_operator_array),
          value: string(),
          valueType: optional(string()),
        })),
      ),
      actions: optional(
        array(object({
          type: enums(rule_action_type_array),
          params: optional(object({})),
        })),
      ),
      stopOnMatch: optional(boolean()),
    }),
    get: selectStruct("correspondenceRule", 2),
  });

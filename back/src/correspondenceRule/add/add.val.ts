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

export const addValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      organizationId: objectIdValidation,
      name: string(),
      description: optional(string()),
      isActive: optional(boolean()),
      priority: optional(number()),
      trigger: enums(rule_trigger_array),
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
      categoryId: optional(objectIdValidation),
    }),
    get: selectStruct("correspondenceRule", 2),
  });

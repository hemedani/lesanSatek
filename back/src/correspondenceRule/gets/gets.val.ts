import {
  boolean,
  enums,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { rule_trigger_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      organizationId: optional(objectIdValidation),
      trigger: optional(enums(rule_trigger_array)),
      isActive: optional(boolean()),
      search: optional(string()),
      categoryId: optional(objectIdValidation),
    }),
    get: selectStruct("correspondenceRule", 2),
  });

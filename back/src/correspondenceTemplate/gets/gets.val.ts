import {
  boolean,
  enums,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { correspondence_direction_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      organizationId: optional(objectIdValidation),
      search: optional(string()),
      direction: optional(enums(correspondence_direction_array)),
      isActive: optional(boolean()),
      categoryId: optional(objectIdValidation),
    }),
    get: selectStruct("correspondenceTemplate", 2),
  });

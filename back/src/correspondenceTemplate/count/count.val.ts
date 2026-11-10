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

export const countValidator = () =>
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
  });

import { boolean, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin, pagination } from "@lib";

export const countValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      organizationId: optional(objectIdValidation),
      search: optional(string()),
      isActive: optional(boolean()),
      parentCategoryId: optional(objectIdValidation),
    }),
  });

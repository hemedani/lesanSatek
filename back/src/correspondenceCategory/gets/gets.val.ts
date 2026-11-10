import { boolean, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      organizationId: optional(objectIdValidation),
      search: optional(string()),
      isActive: optional(boolean()),
      parentCategoryId: optional(objectIdValidation),
    }),
    get: selectStruct("correspondenceCategory", 2),
  });

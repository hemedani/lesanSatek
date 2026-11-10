import { nullable, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const updateRelationsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      parentCategoryId: optional(nullable(objectIdValidation)),
      defaultAssigneeUnitId: optional(nullable(objectIdValidation)),
    }),
    get: selectStruct("correspondenceCategory", 2),
  });

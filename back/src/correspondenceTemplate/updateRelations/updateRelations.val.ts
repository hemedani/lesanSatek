import { nullable, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const updateRelationsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      categoryId: optional(nullable(objectIdValidation)),
    }),
    get: selectStruct("correspondenceTemplate", 2),
  });

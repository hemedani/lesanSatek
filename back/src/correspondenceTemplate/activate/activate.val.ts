import { boolean, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const activateValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      active: optional(boolean()),
    }),
    get: selectStruct("correspondenceTemplate", 2),
  });

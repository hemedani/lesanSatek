import { object, objectIdValidation, string } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const cancelValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      reason: string(),
    }),
    get: selectStruct("correspondence", 2),
  });

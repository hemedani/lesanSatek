import { number, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const createDraftPurchasingRequestValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      wareModelId: optional(objectIdValidation),
      quantity: optional(number()),
      requestingUnitId: optional(objectIdValidation),
    }),
    get: selectStruct("purchasingRequest", 2),
  });

import { object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";

export const renderPreviewValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      values: optional(object({})),
    }),
  });

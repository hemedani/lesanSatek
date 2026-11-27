import { any, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";

export const renderPreviewValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      // `object({})` declares a struct with no fields, so it rejects every key
      // ("Expected a value of type `never`") and the preview never rendered.
      // Template variables are an open string→string map; `record()` breaks the
      // framework's schema walker, so accept the map loosely and normalise it in
      // the action.
      values: optional(any()),
    }),
  });

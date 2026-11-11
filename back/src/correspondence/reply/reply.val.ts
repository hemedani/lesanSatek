import { array, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const replyValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      subject: optional(string()),
      content: optional(string()),
      attachmentIds: optional(array(objectIdValidation)),
    }),
    get: selectStruct("correspondence", 1),
  });

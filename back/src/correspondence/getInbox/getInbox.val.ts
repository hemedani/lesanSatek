import { enums, object, optional } from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const getInboxValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      filter: optional(
        enums(["all", "unread", "overdue", "pendingSignature", "drafts"]),
      ),
    }),
    get: selectStruct("correspondence", 2),
  });

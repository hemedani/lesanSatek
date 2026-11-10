import { number, object } from "lesan";
import { activeRoleMixin } from "@lib";

export const markAllReadValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
    }),
    get: object({
      updated: number(),
    }),
  });

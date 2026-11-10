import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { markAllReadFn } from "./markAllRead.fn.ts";
import { markAllReadValidator } from "./markAllRead.val.ts";

export const markAllReadSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceNotification",
    fn: markAllReadFn,
    actName: "markAllRead",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: markAllReadValidator(),
  });

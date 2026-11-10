import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { markReadFn } from "./markRead.fn.ts";
import { markReadValidator } from "./markRead.val.ts";

export const markReadSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceNotification",
    fn: markReadFn,
    actName: "markRead",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: markReadValidator(),
  });

import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { getInboxFn } from "./getInbox.fn.ts";
import { getInboxValidator } from "./getInbox.val.ts";

export const getInboxSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: getInboxFn,
    actName: "getInbox",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: getInboxValidator(),
  });

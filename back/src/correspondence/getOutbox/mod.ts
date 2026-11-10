import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { getOutboxFn } from "./getOutbox.fn.ts";
import { getOutboxValidator } from "./getOutbox.val.ts";

export const getOutboxSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: getOutboxFn,
    actName: "getOutbox",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: getOutboxValidator(),
  });

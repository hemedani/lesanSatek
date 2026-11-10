import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { bulkActionFn } from "./bulkAction.fn.ts";
import { bulkActionValidator } from "./bulkAction.val.ts";

export const bulkActionSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: bulkActionFn,
    actName: "bulkAction",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: bulkActionValidator(),
  });

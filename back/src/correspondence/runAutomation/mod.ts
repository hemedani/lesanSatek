import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { runAutomationFn } from "./runAutomation.fn.ts";
import { runAutomationValidator } from "./runAutomation.val.ts";

export const runAutomationSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: runAutomationFn,
    actName: "runAutomation",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
      ]),
    ],
    validator: runAutomationValidator(),
  });

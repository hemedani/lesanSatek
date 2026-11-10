import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { completeFn } from "./complete.fn.ts";
import { completeValidator } from "./complete.val.ts";

export const completeSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceRouting",
    fn: completeFn,
    actName: "complete",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: completeValidator(),
  });

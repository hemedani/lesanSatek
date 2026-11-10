import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { activateFn } from "./activate.fn.ts";
import { activateValidator } from "./activate.val.ts";

export const activateSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceRule",
    fn: activateFn,
    actName: "activate",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead"] },
      ]),
    ],
    validator: activateValidator(),
  });

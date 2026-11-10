import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { rejectFn } from "./reject.fn.ts";
import { rejectValidator } from "./reject.val.ts";

export const rejectSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceSignature",
    fn: rejectFn,
    actName: "reject",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: rejectValidator(),
  });

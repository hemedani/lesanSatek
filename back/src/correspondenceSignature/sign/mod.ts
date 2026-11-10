import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { signFn } from "./sign.fn.ts";
import { signValidator } from "./sign.val.ts";

export const signSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceSignature",
    fn: signFn,
    actName: "sign",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: signValidator(),
  });

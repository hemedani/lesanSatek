import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { getLinkedContextFn } from "./getLinkedContext.fn.ts";
import { getLinkedContextValidator } from "./getLinkedContext.val.ts";

export const getLinkedContextSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: getLinkedContextFn,
    actName: "getLinkedContext",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: getLinkedContextValidator(),
  });

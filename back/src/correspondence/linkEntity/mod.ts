import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { linkEntityFn } from "./linkEntity.fn.ts";
import { linkEntityValidator } from "./linkEntity.val.ts";

export const linkEntitySetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: linkEntityFn,
    actName: "linkEntity",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee"] },
      ]),
    ],
    validator: linkEntityValidator(),
  });

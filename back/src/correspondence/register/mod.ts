import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { registerFn } from "./register.fn.ts";
import { registerValidator } from "./register.val.ts";

export const registerSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: registerFn,
    actName: "register",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: registerValidator(),
  });

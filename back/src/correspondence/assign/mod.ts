import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { assignFn } from "./assign.fn.ts";
import { assignValidator } from "./assign.val.ts";

export const assignSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: assignFn,
    actName: "assign",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: assignValidator(),
  });

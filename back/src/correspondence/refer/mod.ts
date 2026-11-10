import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { referFn } from "./refer.fn.ts";
import { referValidator } from "./refer.val.ts";

export const referSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: referFn,
    actName: "refer",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: referValidator(),
  });

import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { suggestRoutingFn } from "./suggestRouting.fn.ts";
import { suggestRoutingValidator } from "./suggestRouting.val.ts";

export const suggestRoutingSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: suggestRoutingFn,
    actName: "suggestRouting",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee"] },
      ]),
    ],
    validator: suggestRoutingValidator(),
  });

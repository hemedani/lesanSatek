import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { decideFn } from "./decide.fn.ts";
import { decideValidator } from "./decide.val.ts";

export const decideSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceRouting",
    fn: decideFn,
    actName: "decide",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: decideValidator(),
  });

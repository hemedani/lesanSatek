import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { getThreadFn } from "./getThread.fn.ts";
import { getThreadValidator } from "./getThread.val.ts";

export const getThreadSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: getThreadFn,
    actName: "getThread",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: getThreadValidator(),
  });

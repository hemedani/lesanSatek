import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { getStatsFn } from "./getStats.fn.ts";
import { getStatsValidator } from "./getStats.val.ts";

export const getStatsSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: getStatsFn,
    actName: "getStats",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
      ]),
    ],
    validator: getStatsValidator(),
  });

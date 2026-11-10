import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { getTimelineFn } from "./getTimeline.fn.ts";
import { getTimelineValidator } from "./getTimeline.val.ts";

export const getTimelineSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: getTimelineFn,
    actName: "getTimeline",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: getTimelineValidator(),
  });

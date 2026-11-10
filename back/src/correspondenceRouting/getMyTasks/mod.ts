import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { getMyTasksFn } from "./getMyTasks.fn.ts";
import { getMyTasksValidator } from "./getMyTasks.val.ts";

export const getMyTasksSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceRouting",
    fn: getMyTasksFn,
    actName: "getMyTasks",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: getMyTasksValidator(),
  });

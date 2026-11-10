import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { dispatchFn } from "./dispatch.fn.ts";
import { dispatchValidator } from "./dispatch.val.ts";

export const dispatchSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceNotification",
    fn: dispatchFn,
    actName: "dispatch",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
      ]),
    ],
    validator: dispatchValidator(),
  });

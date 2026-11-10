import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { archiveFn } from "./archive.fn.ts";
import { archiveValidator } from "./archive.val.ts";

export const archiveSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: archiveFn,
    actName: "archive",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: archiveValidator(),
  });

import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { renderPreviewFn } from "./renderPreview.fn.ts";
import { renderPreviewValidator } from "./renderPreview.val.ts";

export const renderPreviewSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceTemplate",
    fn: renderPreviewFn,
    actName: "renderPreview",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee"] },
      ]),
    ],
    validator: renderPreviewValidator(),
  });

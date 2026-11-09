import { assert, assertEquals } from "@std/assert";
import { feature_array } from "../../models/featureConstants.ts";
import * as excludes from "../../models/excludes.ts";

const correspondenceFeatures = [
  "canManageCorrespondence",
  "canReadCorrespondence",
  "canReferCorrespondence",
  "canApproveCorrespondence",
  "canArchiveCorrespondence",
  "canDispatchCorrespondence",
  "canManageCorrespondenceTemplates",
  "canManageCorrespondenceRules",
  "canViewCorrespondenceReports",
  "canUseCorrespondenceAI",
];

const correspondenceExcludes = [
  "correspondence_excludes",
  "correspondenceRouting_excludes",
  "correspondenceSignature_excludes",
  "correspondenceTemplate_excludes",
  "correspondenceCategory_excludes",
  "correspondenceRule_excludes",
  "correspondenceLink_excludes",
  "correspondenceNotification_excludes",
  "correspondenceSequence_excludes",
];

Deno.test("feature_array contains all correspondence features", () => {
  for (const feature of correspondenceFeatures) {
    assert(
      (feature_array as readonly string[]).includes(feature),
      `feature_array is missing ${feature}`,
    );
  }
});

Deno.test("models/excludes exports all correspondence excludes arrays", () => {
  for (const name of correspondenceExcludes) {
    const value = (excludes as Record<string, unknown>)[name];
    assertEquals(Array.isArray(value), true, `missing ${name}`);
    assertEquals(value, ["createdAt", "updatedAt"], `bad ${name}`);
  }
});

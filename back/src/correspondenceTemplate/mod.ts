import { addSetup } from "./add/mod.ts";
import { getSetup } from "./get/mod.ts";
import { getsSetup } from "./gets/mod.ts";
import { updateSetup } from "./update/mod.ts";
import { updateRelationsSetup } from "./updateRelations/mod.ts";
import { removeSetup } from "./remove/mod.ts";
import { countSetup } from "./count/mod.ts";
import { renderPreviewSetup } from "./renderPreview/mod.ts";
import { duplicateSetup } from "./duplicate/mod.ts";
import { activateSetup } from "./activate/mod.ts";

export const correspondenceTemplateSetup = () => {
  addSetup();
  getSetup();
  getsSetup();
  updateSetup();
  updateRelationsSetup();
  removeSetup();
  countSetup();
  renderPreviewSetup();
  duplicateSetup();
  activateSetup();
};

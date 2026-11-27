import { CorrespondenceSettingsPage } from "@/components/correspondence/correspondence-settings-page";

export default async function AdminCorrespondenceTemplatesPage() {
  return <CorrespondenceSettingsPage basePath="/admin/correspondence" defaultTab="templates" />;
}

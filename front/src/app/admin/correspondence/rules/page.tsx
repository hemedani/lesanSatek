import { CorrespondenceSettingsPage } from "@/components/correspondence/correspondence-settings-page";

export default async function AdminCorrespondenceRulesPage() {
  return <CorrespondenceSettingsPage basePath="/admin/correspondence" defaultTab="rules" />;
}

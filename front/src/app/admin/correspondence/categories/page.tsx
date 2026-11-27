import { CorrespondenceSettingsPage } from "@/components/correspondence/correspondence-settings-page";

export default async function AdminCorrespondenceCategoriesPage() {
  return <CorrespondenceSettingsPage basePath="/admin/correspondence" defaultTab="categories" />;
}

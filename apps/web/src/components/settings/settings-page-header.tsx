import { PageHeader } from '@/components/app/page-header';

type SettingsPageHeaderProps = {
  title: string;
  description: string;
};

export function SettingsPageHeader({
  title,
  description,
}: SettingsPageHeaderProps) {
  return <PageHeader subtitle={description} title={title} />;
}

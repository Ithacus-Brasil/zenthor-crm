type SettingsPageHeaderProps = {
  title: string;
  description: string;
};

export function SettingsPageHeader({
  title,
  description,
}: SettingsPageHeaderProps) {
  return (
    <header className="space-y-1">
      <h1 className="text-page-title">{title}</h1>
      <p className="text-[13px] text-texto2">{description}</p>
    </header>
  );
}

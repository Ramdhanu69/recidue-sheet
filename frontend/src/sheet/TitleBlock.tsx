export interface TitleBlockProps {
  sheetNumber?: string;
  profileName?: string;
  title?: string;
}

export function TitleBlock({
  sheetNumber = '01',
  profileName = 'No profile loaded',
  title = 'Industrial Sludge',
}: TitleBlockProps) {
  return (
    <div className="title-block" aria-label="Sheet title block">
      <div className="type-eyebrow title-block__eyebrow">
        {title} · Sheet {sheetNumber}
      </div>
      <div className="type-meta title-block__profile">{profileName}</div>
    </div>
  );
}

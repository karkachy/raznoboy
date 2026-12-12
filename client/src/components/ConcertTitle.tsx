export function ConcertTitle({ title }: { title: string }) {
  const separator = title.indexOf(': ');
  if (separator <= 0) return <span>{title}</span>;

  return (
    <span>
      {title.slice(0, separator)}
      <span className="af-title-separator">: </span>
      <span className="af-subtitle">{title.slice(separator + 2)}</span>
    </span>
  );
}

export function TrendChart({
  data,
}: {
  data: Array<{ date: string; uploads: number; files: number; downloads: number }>;
}) {
  const width = 720;
  const height = 200;
  const padX = 28;
  const padY = 18;
  const max = Math.max(1, ...data.map((entry) => Math.max(entry.uploads, entry.downloads)));
  const stepX = data.length > 1 ? (width - padX * 2) / (data.length - 1) : 0;

  function points(key: "uploads" | "downloads") {
    return data.map((entry, index) => {
      const x = padX + index * stepX;
      const y = height - padY - (entry[key] / max) * (height - padY * 2);
      return `${x},${y}`;
    });
  }

  return (
    <div>
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-primary" />
          Uploads
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-success" />
          Downloads
        </span>
        <span className="ml-auto">Last 14 days</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 h-48 w-full" role="img" aria-label="Uploads and downloads over the last 14 days">
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = height - padY - ratio * (height - padY * 2);
          return <line key={ratio} x1={padX} x2={width - padX} y1={y} y2={y} stroke="currentColor" strokeOpacity={0.08} strokeDasharray="3 4" />;
        })}
        <polyline points={points("uploads").join(" ")} fill="none" stroke="var(--primary)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={points("downloads").join(" ")} fill="none" stroke="var(--success)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {data.map((entry, index) => {
          if (index % 2 !== 0 && index !== data.length - 1) return null;
          return (
            <text key={entry.date} x={padX + index * stepX} y={height - 2} textAnchor="middle" className="fill-current text-[10px] opacity-50">
              {entry.date.slice(5)}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

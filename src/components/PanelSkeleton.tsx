export function PanelSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4 animate-pulse">
      <div className="flex items-center justify-between gap-4">
        <div className="h-5 w-48 bg-[#E2E6EC] rounded" />
        <div className="h-9 w-36 bg-[#F1F3F6] rounded" />
      </div>
      <div className="border-t border-[#E2E6EC] pt-4 space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="grid grid-cols-12 gap-4 items-center py-1">
            <div className="col-span-2 h-4 bg-[#F1F3F6] rounded" />
            <div className="col-span-3 h-4 bg-[#E2E6EC] rounded" />
            <div className="col-span-2 h-4 bg-[#F1F3F6] rounded" />
            <div className="col-span-2 h-4 bg-[#F1F3F6] rounded" />
            <div className="col-span-3 h-4 bg-[#E2E6EC] rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

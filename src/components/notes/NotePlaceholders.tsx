import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";

export function PendingNoteRows({ columns }: { columns: number }) {
  return [0, 1, 2, 3, 4].map((row) => (
    <tr key={row}>
      {Array.from({ length: columns }, (_, index) => (
        <td key={index} className="h-11 px-2 first:pl-3.5"><SkeletonText className={index ? "w-[65%]" : "w-[82%]"} /></td>
      ))}
    </tr>
  ));
}

export function PendingNoteCards({ all = false }: { all?: boolean }) {
  return (
    <SkeletonRows count={5} className="flex flex-col gap-0.5 px-3.5 py-[11px]">
      <span className="text-md"><SkeletonText className="w-[52%]" /></span>
      <span className={all ? "mt-0.5 text-xs leading-[18px]" : "text-xs"}><SkeletonText className="w-[78%]" /></span>
    </SkeletonRows>
  );
}

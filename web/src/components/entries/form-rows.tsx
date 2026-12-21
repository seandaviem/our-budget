import { ChevronRight } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** List rows for the phone-style forms: an icon, a label and the current value on the right. */
export const rowClass =
  "relative flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] focus-within:bg-muted focus-visible:bg-muted focus-visible:outline-none";

export function RowBody({
  icon: Icon,
  label,
  display,
  chevron = true,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  display: ReactNode;
  chevron?: boolean;
}) {
  return (
    <>
      <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="flex-1 text-muted-foreground">
        {label}
        <span className="sr-only">,</span>
      </span>
      <span className="truncate font-semibold">{display}</span>
      {chevron ? <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" /> : <span className="w-4" />}
    </>
  );
}

/** A list row whose whole area is a native select, so phones show their own picker. */
export function SelectRow({
  id,
  icon,
  label,
  name,
  value,
  onChange,
  display,
  invalid,
  children,
}: {
  id: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  display: ReactNode;
  invalid?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn(rowClass, invalid && "bg-destructive/5")}>
      <RowBody icon={icon} label={label} display={display} />
      <select
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        aria-invalid={invalid || undefined}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        {children}
      </select>
    </div>
  );
}

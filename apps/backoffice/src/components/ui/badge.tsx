import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide", {
  variants: { variant: {
    default: "border-emerald-700/50 bg-emerald-900/40 text-emerald-200",
    secondary: "border-slate-600/50 bg-slate-700/40 text-slate-200",
    warning: "border-amber-700/50 bg-amber-900/40 text-amber-200",
    destructive: "border-red-700/50 bg-red-900/40 text-red-200",
    outline: "border-border text-muted-foreground",
  }}, defaultVariants: {variant:"secondary"},
});
function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({variant,className}))} {...props} />;
}
export { Badge, badgeVariants };

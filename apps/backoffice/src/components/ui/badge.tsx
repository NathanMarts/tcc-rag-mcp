import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide", {
  variants: { variant: {
    default: "border-orange-600/50 bg-orange-950/35 text-orange-200",
    secondary: "border-zinc-500/40 bg-zinc-700/35 text-zinc-200",
    warning: "border-orange-700/60 bg-orange-950/50 text-orange-200",
    destructive: "border-red-700/50 bg-red-900/40 text-red-200",
    outline: "border-border text-muted-foreground",
  }}, defaultVariants: {variant:"secondary"},
});
function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({variant,className}))} {...props} />;
}
export { Badge, badgeVariants };

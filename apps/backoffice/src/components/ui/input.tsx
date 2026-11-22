import * as React from "react";
import { cn } from "@/lib/utils";
function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return <input type={type} data-slot="input" className={cn("h-10 w-full rounded-lg border border-input bg-card/70 px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary/70 focus-visible:ring-2 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50", className)} {...props} />;
}
export { Input };

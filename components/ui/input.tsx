import * as React from "react";

import { cn } from "@/lib/utils";

// Extend Input props to accept null values (common with react-hook-form)
interface InputProps extends Omit<React.ComponentProps<"input">, "value"> {
  value?: string | number | readonly string[] | null | undefined;
}

function Input({ className, type, value, ...props }: InputProps) {
  // Handle null values - HTML inputs don't accept null, convert to empty string
  const safeValue = value ?? '';
  
  return (
    <input
      type={type}
      data-slot="input"
      value={safeValue}
      className={cn(
        "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input flex h-16 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow,border-width] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "hover:border-orange-400 focus-visible:border-2 focus-visible:border-orange-500 focus-visible:ring-orange-500/50 focus-visible:ring-[3px]",
        "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  );
}

export { Input };

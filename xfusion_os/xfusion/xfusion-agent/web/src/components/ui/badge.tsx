import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-1 font-compressed text-[0.65rem] tracking-[0.15em] uppercase transition-colors backdrop-blur-sm",
  {
    variants: {
      variant: {
        default: "border-foreground/20 bg-foreground/10 text-foreground shadow-[0_12px_34px_-24px_rgba(255,230,203,0.9)]",
        secondary: "border-border/70 bg-secondary/80 text-secondary-foreground",
        destructive: "border-destructive/30 bg-destructive/15 text-destructive",
        outline: "border-border/70 bg-background/20 text-muted-foreground",
        success: "grain border-emerald-500/25 bg-emerald-500/12 text-emerald-200 shadow-[0_12px_34px_-24px_rgba(16,185,129,0.85)]",
        warning: "border-warning/30 bg-warning/15 text-warning",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof badgeVariants>) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

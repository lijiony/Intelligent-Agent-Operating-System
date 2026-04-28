import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border font-mondwest text-xs tracking-[0.1em] uppercase transition-all duration-200 cursor-pointer"
  + " shadow-[0_14px_40px_-24px_rgba(0,0,0,0.9)] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "border-foreground/10 bg-foreground/90 text-[var(--background-base)] hover:-translate-y-[1px] hover:bg-foreground hover:shadow-[0_18px_46px_-24px_rgba(255,230,203,0.85)]",
        destructive: "border-destructive/20 bg-destructive text-destructive-foreground hover:-translate-y-[1px] hover:bg-destructive/90",
        outline: "border-border/70 bg-background/20 text-foreground hover:-translate-y-[1px] hover:bg-foreground/10 hover:text-foreground",
        secondary: "border-border/60 bg-secondary/80 text-secondary-foreground hover:-translate-y-[1px] hover:bg-secondary",
        ghost: "border-transparent bg-transparent shadow-none hover:bg-foreground/10 hover:text-foreground",
        link: "text-foreground underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 px-3 text-[0.65rem]",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export function Button({
  className,
  variant,
  size,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

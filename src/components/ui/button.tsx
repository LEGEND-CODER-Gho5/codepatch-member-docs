import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-outline" | "dark";
export type ButtonSize = "xs" | "sm" | "md";

export function buttonStyles({
  variant = "secondary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  // Pills, as on the Sprout2STEM site; the main action is the site's glowing lime.
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-200 active:scale-[0.97] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
    size === "xs" && "h-7 px-2.5 text-[12px] [&_svg]:size-3.5",
    size === "sm" && "h-8 px-3 text-[13px] [&_svg]:size-4",
    size === "md" && "h-9 px-4 text-[13.5px] [&_svg]:size-4",
    variant === "primary" &&
      "bg-[linear-gradient(180deg,#dcff6e,#a6e82a)] font-semibold text-sprout-ink shadow-[0_0_0_1px_rgba(200,245,66,0.6),0_8px_26px_-8px_rgba(166,232,42,0.55)] hover:bg-[linear-gradient(180deg,#eaffa0,#c8f542)] hover:shadow-[0_0_0_1px_#dcff6e,0_10px_34px_-6px_rgba(200,245,66,0.65)]",
    variant === "secondary" &&
      "border border-zinc-300 bg-surface text-zinc-800 shadow-[0_1px_1px_rgba(0,0,0,0.04)] hover:border-brand-400 hover:bg-brand-50 hover:text-zinc-950 active:bg-brand-100",
    variant === "ghost" && "text-zinc-700 hover:bg-brand-50 hover:text-zinc-950",
    variant === "danger" && "bg-danger text-white shadow-[0_1px_2px_rgba(80,10,10,0.25)] hover:bg-danger-hover",
    variant === "danger-outline" && "border border-red-200 bg-surface text-red-700 hover:border-red-300 hover:bg-red-50",
    variant === "dark" &&
      "border border-white/15 bg-white/[0.06] text-zinc-200 hover:border-sprout-mint/60 hover:bg-sprout-green/15 hover:text-white",
    className,
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize };

export function Button({ variant, size, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonStyles({ variant, size, className })} {...props} />;
}

type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
};

export function ButtonLink({ href, variant, size, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link href={href} className={buttonStyles({ variant, size, className })} {...rest}>
      {children}
    </Link>
  );
}

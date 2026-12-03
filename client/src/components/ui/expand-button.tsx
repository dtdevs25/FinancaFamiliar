import * as React from "react";
import { cn } from "@/lib/utils";

export interface ExpandButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: React.ReactNode;
  label: string;
  variant?: "gold" | "glass" | "success" | "danger";
  size?: "sm" | "md";
}

const VARIANT_CLASSES: Record<NonNullable<ExpandButtonProps["variant"]>, string> = {
  gold:
    "bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#e5c158] text-[#110622] border border-[#f3dc88]/40 shadow-[0_4px_14px_rgba(212,175,55,0.28)] hover:brightness-110",
  glass:
    "bg-[#1b0b33]/75 text-[#f3dc88] border border-[#d4af37]/35 hover:bg-[#d4af37]/20 hover:border-[#d4af37]/60 hover:text-white",
  success:
    "bg-emerald-500/15 text-emerald-300 border border-emerald-400/35 hover:bg-emerald-500/25 hover:text-emerald-200",
  danger:
    "bg-rose-500/15 text-rose-300 border border-rose-400/35 hover:bg-rose-500/25 hover:text-rose-200",
};

const SIZE_CLASSES: Record<NonNullable<ExpandButtonProps["size"]>, string> = {
  sm: "h-8 px-2 text-[11px]",
  md: "h-10 px-2.5 text-xs",
};

/**
 * Botão compacto de ícone que desliza suavemente no hover para revelar o rótulo.
 */
export const ExpandButton = React.forwardRef<HTMLButtonElement, ExpandButtonProps>(
  ({ icon, label, variant = "gold", size = "md", className, type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        title={label}
        className={cn(
          "group/eb inline-flex items-center justify-center rounded-full font-bold transition-all duration-300 ease-out cursor-pointer select-none disabled:opacity-50 disabled:pointer-events-none shrink-0",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        <span className="inline-flex items-center justify-center shrink-0">
          {icon}
        </span>
        <span className="max-w-0 opacity-0 overflow-hidden whitespace-nowrap transition-all duration-300 ease-out group-hover/eb:max-w-[180px] group-hover/eb:opacity-100 group-hover/eb:ml-1.5 group-focus-visible/eb:max-w-[180px] group-focus-visible/eb:opacity-100 group-focus-visible/eb:ml-1.5">
          {label}
        </span>
      </button>
    );
  }
);

ExpandButton.displayName = "ExpandButton";

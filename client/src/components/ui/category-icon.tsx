import {
  Home,
  Utensils,
  Car,
  Zap,
  Droplets,
  Wifi,
  Smartphone,
  Wrench,
  ShoppingCart,
  ShoppingBag,
  HeartPulse,
  GraduationCap,
  Gamepad2,
  Film,
  Music,
  BookOpen,
  Gift,
  Briefcase,
  Landmark,
  CreditCard,
  Shield,
  Receipt,
  Baby,
  PawPrint,
  Plane,
  Fuel,
  Dumbbell,
  Pill,
  Coffee,
  Tag,
  Wallet,
  Coins,
  Target,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const FA_TO_LUCIDE: Record<string, LucideIcon> = {
  "fa-home": Home,
  "fa-house": Home,
  "fa-utensils": Utensils,
  "fa-hamburger": Utensils,
  "fa-pizza-slice": Utensils,
  "fa-coffee": Coffee,
  "fa-car": Car,
  "fa-bus": Car,
  "fa-taxi": Car,
  "fa-gas-pump": Fuel,
  "fa-plane": Plane,
  "fa-bolt": Zap,
  "fa-tint": Droplets,
  "fa-water": Droplets,
  "fa-wifi": Wifi,
  "fa-laptop": Wifi,
  "fa-phone": Smartphone,
  "fa-mobile": Smartphone,
  "fa-mobile-alt": Smartphone,
  "fa-wrench": Wrench,
  "fa-tools": Wrench,
  "fa-shopping-cart": ShoppingCart,
  "fa-shopping-bag": ShoppingBag,
  "fa-store": ShoppingBag,
  "fa-heart": HeartPulse,
  "fa-heartbeat": HeartPulse,
  "fa-medkit": HeartPulse,
  "fa-hospital": HeartPulse,
  "fa-pills": Pill,
  "fa-dumbbell": Dumbbell,
  "fa-graduation-cap": GraduationCap,
  "fa-book": BookOpen,
  "fa-gamepad": Gamepad2,
  "fa-film": Film,
  "fa-music": Music,
  "fa-gift": Gift,
  "fa-briefcase": Briefcase,
  "fa-university": Landmark,
  "fa-landmark": Landmark,
  "fa-credit-card": CreditCard,
  "fa-shield-alt": Shield,
  "fa-shield": Shield,
  "fa-receipt": Receipt,
  "fa-file-invoice-dollar": Receipt,
  "fa-baby": Baby,
  "fa-paw": PawPrint,
  "fa-wallet": Wallet,
  "fa-coins": Coins,
  "fa-dollar-sign": Coins,
  "fa-bullseye": Target,
  "fa-tag": Tag,
  "fa-tags": Tag,
};

interface CategoryIconProps {
  icon?: string | null;
  name?: string;
  className?: string;
  size?: number;
}

/**
 * Renderiza ícones de categoria de forma confiável:
 * - Suporta emojis (ex: "🏠", "🍔")
 * - Converte classes legadas FontAwesome (ex: "fas fa-home") para ícones Lucide nítidos
 * - Fallback elegante para <Tag />
 */
export function CategoryIcon({ icon, name, className, size = 16 }: CategoryIconProps) {
  const raw = (icon || "").trim();

  if (!raw) {
    return <Tag size={size} className={cn("shrink-0", className)} />;
  }

  // Verifica se é classe FontAwesome legada (ex: "fas fa-home", "fa-solid fa-car", "fa-tag")
  if (raw.includes("fa-")) {
    const tokens = raw.split(/\s+/);
    const faToken = tokens.find((t) => t.startsWith("fa-") && t !== "fa-solid" && t !== "fa-regular" && t !== "fa-brands");
    const LucideComp = (faToken && FA_TO_LUCIDE[faToken]) || Tag;
    return <LucideComp size={size} className={cn("shrink-0", className)} />;
  }

  // Caso contrário, trata como emoji ou texto curto
  return (
    <span
      role="img"
      aria-label={name || "categoria"}
      className={cn("inline-flex items-center justify-center leading-none select-none shrink-0", className)}
      style={{ fontSize: `${size}px` }}
    >
      {raw}
    </span>
  );
}

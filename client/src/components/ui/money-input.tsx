import * as React from "react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Calculator } from "lucide-react";
import CalculatorModal from "@/components/modals/CalculatorModal";
import { Button } from "@/components/ui/button";

export interface MoneyInputProps
    extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
    value: string;
    onChange: (value: string) => void;
}

export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
    ({ className, value, onChange, ...props }, ref) => {
        const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);

        // Format numeric value (1234.56) to PT-BR display (1.234,56)
        const formatDisplay = (val: string | number) => {
            if (!val) return "0,00";
            const numberVal = typeof val === 'string' ? parseFloat(val) : val;
            if (isNaN(numberVal)) return "0,00";

            return new Intl.NumberFormat("pt-BR", {
                style: "decimal",
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            }).format(numberVal);
        };

        const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
            let rawValue = e.target.value;

            // Remove everything that is not a digit
            const digits = rawValue.replace(/\D/g, "");

            // Convert to cents (divide by 100)
            const numberValue = parseInt(digits || "0", 10) / 100;

            // Pass standard format (1234.56) to parent
            onChange(numberValue.toFixed(2));
        };

        const handleCalculatorConfirm = (newValue: number) => {
            // Calculator returns a float number (ex: 1250.5)
            // We convert to string format expected by parent
            onChange(newValue.toFixed(2));
            setIsCalculatorOpen(false);
        };

        return (
            <div className="relative w-full">
                {/* R$ Prefix/Icon embedded */}
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#e5c158] font-bold text-lg pointer-events-none z-10 transition-colors">
                    R$
                </span>

                <Input
                    {...props}
                    ref={ref}
                    type="text"
                    inputMode="numeric"
                    value={formatDisplay(value)}
                    onChange={handleChange}
                    className={cn("text-left pl-10 pr-10", className)}
                // pl-10 for 'R$', pr-10 for calculator button
                // Note: User passed className might override padding, we should be careful.
                // But usually utility classes append. We want to ensure padding.
                // Let's hardcode padding via style or ensure utility precedence if needed.
                // The 'className' prop usually comes from parent with 'pl-10'. 
                // We will rely on that or enforce it here if missing. 
                // Actually, let's FORCE pl-12 to be safe for R$ and pr-10 for Calc.
                />

                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 text-muted-foreground hover:text-primary transition-colors hover:bg-transparent z-10"
                    onClick={() => setIsCalculatorOpen(true)}
                    tabIndex={-1}
                    title="Abrir calculadora"
                >
                    <Calculator size={18} />
                </Button>

                <CalculatorModal
                    isOpen={isCalculatorOpen}
                    onClose={() => setIsCalculatorOpen(false)}
                    onConfirm={handleCalculatorConfirm}
                    initialValue={parseFloat(value) || 0}
                />
            </div>
        );
    }
);
MoneyInput.displayName = "MoneyInput";

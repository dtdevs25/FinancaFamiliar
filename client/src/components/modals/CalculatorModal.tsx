import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Delete, Eraser, Calculator } from "lucide-react";

interface CalculatorModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (value: number) => void;
    initialValue?: number;
}

export default function CalculatorModal({ isOpen, onClose, onConfirm, initialValue = 0 }: CalculatorModalProps) {
    // State-based logic instead of eval string
    const [display, setDisplay] = useState("0");
    const [previousValue, setPreviousValue] = useState<number | null>(null);
    const [operator, setOperator] = useState<string | null>(null);
    const [waitingForNewValue, setWaitingForNewValue] = useState(false);

    // History display string (e.g., "150 +")
    const [history, setHistory] = useState("");

    // Initialize/Reset
    useEffect(() => {
        if (isOpen) {
            const startVal = initialValue ? String(initialValue) : "0";
            setDisplay(startVal);
            setPreviousValue(null);
            setOperator(null);
            setWaitingForNewValue(true);
            setHistory("");
        }
    }, [isOpen, initialValue]);

    const calculate = (a: number, b: number, op: string): number => {
        switch (op) {
            case "+": return a + b;
            case "-": return a - b;
            case "*": return a * b;
            case "/": return b === 0 ? 0 : a / b;
            default: return b;
        }
    };

    const handleNumber = (num: string) => {
        if (waitingForNewValue) {
            setDisplay(num);
            setWaitingForNewValue(false);
        } else {
            // Prevent multiple left zeros
            if (display === "0" && num === "0") return;
            // Prevent max length overflow
            if (display.length > 12) return;

            if (display === "0") {
                setDisplay(num);
            } else {
                setDisplay(display + num);
            }
        }
    };

    const handleOperator = (op: string) => {
        const currentValue = parseFloat(display);

        if (previousValue === null) {
            setPreviousValue(currentValue);
            setOperator(op);
            setWaitingForNewValue(true);
            setHistory(`${currentValue} ${op}`);
        } else if (operator) {
            // If user repeatedly hits operator, just update operator
            if (waitingForNewValue) {
                setOperator(op);
                setHistory(`${previousValue} ${op}`);
            } else {
                // Chaining: Calculate pending first
                const result = calculate(previousValue, currentValue, operator);
                const formattedResult = parseFloat(result.toFixed(2));

                setPreviousValue(formattedResult);
                setDisplay(String(formattedResult));
                setOperator(op);
                setWaitingForNewValue(true);
                setHistory(`${formattedResult} ${op}`);
            }
        }
    };

    const handleEqual = () => {
        if (operator && previousValue !== null) {
            const currentValue = parseFloat(display);
            const result = calculate(previousValue, currentValue, operator);
            const formattedResult = parseFloat(result.toFixed(2));

            setDisplay(String(formattedResult));
            setPreviousValue(null);
            setOperator(null);
            setWaitingForNewValue(true); // User can type new number to start fresh
            setHistory("");
        }
    };

    const handleClear = () => {
        setDisplay("0");
        setPreviousValue(null);
        setOperator(null);
        setWaitingForNewValue(false);
        setHistory("");
    };

    const handleBackspace = () => {
        if (waitingForNewValue) return;

        if (display.length === 1) {
            setDisplay("0");
        } else {
            setDisplay(display.slice(0, -1));
        }
    };

    const handleDot = () => {
        if (waitingForNewValue) {
            setDisplay("0.");
            setWaitingForNewValue(false);
        } else if (!display.includes(".")) {
            setDisplay(display + ".");
        }
    };

    const handleConfirm = () => {
        // If there is a pending operation, calculate it first
        if (operator && previousValue !== null && !waitingForNewValue) {
            const currentValue = parseFloat(display);
            const result = calculate(previousValue, currentValue, operator);
            onConfirm(parseFloat(result.toFixed(2)));
        } else {
            onConfirm(parseFloat(display));
        }
        onClose();
    };

    // Keyboard support
    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            const key = e.key;

            if (/^[0-9]$/.test(key)) {
                e.preventDefault();
                handleNumber(key);
            } else if (['+', '-', '*', '/'].includes(key)) {
                e.preventDefault();
                handleOperator(key);
            } else if (key === 'Enter') {
                e.preventDefault();
                // Logic: If plain enter, confirm. If math needed?
                // Standard behavior: Enter = Equal.
                // But we want to confirm value too.
                // Let's say: If operator pending -> Equal. If no operator -> Confirm.
                if (operator && previousValue !== null) {
                    handleEqual();
                } else {
                    handleConfirm();
                }
            } else if (key === '.' || key === ',') {
                e.preventDefault();
                handleDot();
            } else if (key === 'Backspace') {
                e.preventDefault();
                handleBackspace();
            } else if (key === 'Escape' || key === 'Delete') {
                e.preventDefault();
                handleClear();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, display, previousValue, operator, waitingForNewValue]);

    const Btn = ({ label, onClick, className = "", variant = "ghost", title }: any) => (
        <Button
            type="button"
            variant={variant}
            onClick={onClick}
            title={title}
            className={`h-10 text-base font-bold rounded-xl border transition-all focus:outline-none focus:ring-2 focus:ring-[#d4af37]/40 ${className}`}
        >
            {label}
        </Button>
    );

    const numBtnClass =
        "bg-[#1f0c3d] hover:bg-[#2c1254] active:scale-95 text-white border-[#d4af37]/20 hover:border-[#d4af37]/50";
    const opBtnClass =
        "bg-[#d4af37]/15 hover:bg-[#d4af37]/25 active:scale-95 text-[#f3dc88] border-[#d4af37]/35";

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[300px] p-4 bg-[#16092b]/95 backdrop-blur-2xl border border-[#d4af37]/40 rounded-2xl shadow-2xl gap-3 text-purple-50">
                <DialogHeader className="p-0 space-y-0">
                    <DialogTitle className="flex items-center gap-2 text-xs text-[#f3dc88] uppercase tracking-wider font-bold">
                        <Calculator size={14} /> Calculadora
                    </DialogTitle>
                </DialogHeader>

                {/* Display */}
                <div className="bg-[#0d041b] px-3.5 py-2.5 rounded-xl border border-[#d4af37]/25 text-right shadow-inner">
                    <div className="h-5 text-xs text-[#f3dc88]/70 font-mono overflow-hidden flex justify-end items-center">
                        {history || <span className="opacity-0">.</span>}
                    </div>
                    <div className="text-2xl font-black font-mono text-white overflow-x-auto whitespace-nowrap scrollbar-hide tracking-tight">
                        {display}
                    </div>
                </div>

                {/* Keypad */}
                <div className="grid grid-cols-4 gap-1.5">
                    <Btn
                        label="C"
                        title="Limpar tudo (Esc)"
                        onClick={handleClear}
                        className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-400/35 text-sm"
                    />
                    <Btn
                        label={<Eraser size={16} />}
                        title="Apagar último dígito (Backspace)"
                        onClick={handleBackspace}
                        className="bg-purple-900/60 hover:bg-purple-800/70 text-purple-200 border-purple-400/25"
                    />
                    <Btn label="÷" title="Dividir (/)" onClick={() => handleOperator("/")} className={opBtnClass} />
                    <Btn label="×" title="Multiplicar (*)" onClick={() => handleOperator("*")} className={opBtnClass} />

                    <Btn label="7" onClick={() => handleNumber("7")} className={numBtnClass} />
                    <Btn label="8" onClick={() => handleNumber("8")} className={numBtnClass} />
                    <Btn label="9" onClick={() => handleNumber("9")} className={numBtnClass} />
                    <Btn label="−" title="Subtrair (-)" onClick={() => handleOperator("-")} className={opBtnClass} />

                    <Btn label="4" onClick={() => handleNumber("4")} className={numBtnClass} />
                    <Btn label="5" onClick={() => handleNumber("5")} className={numBtnClass} />
                    <Btn label="6" onClick={() => handleNumber("6")} className={numBtnClass} />
                    <Btn label="+" title="Somar (+)" onClick={() => handleOperator("+")} className={opBtnClass} />

                    <Btn label="1" onClick={() => handleNumber("1")} className={numBtnClass} />
                    <Btn label="2" onClick={() => handleNumber("2")} className={numBtnClass} />
                    <Btn label="3" onClick={() => handleNumber("3")} className={numBtnClass} />
                    <Btn
                        label="="
                        title="Calcular resultado"
                        onClick={handleEqual}
                        className="row-span-2 bg-gradient-to-b from-[#d4af37] to-[#b8860b] hover:from-[#e5c453] hover:to-[#c99714] text-[#0b0518] border-[#f3dc88]/50 font-black h-auto shadow-md shadow-[#d4af37]/20"
                    />

                    <Btn label="0" onClick={() => handleNumber("0")} className={`col-span-2 ${numBtnClass}`} />
                    <Btn label="," title="Separador decimal" onClick={handleDot} className={numBtnClass} />
                </div>

                <Button
                    type="button"
                    className="w-full mt-0.5 bg-gradient-to-r from-[#b8860b] via-[#d4af37] to-[#b8860b] hover:brightness-110 text-[#0b0518] font-black h-10 text-xs rounded-xl shadow-lg shadow-[#d4af37]/20 uppercase tracking-wider"
                    onClick={handleConfirm}
                >
                    Confirmar Valor (Enter)
                </Button>
            </DialogContent>
        </Dialog>
    );
}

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

    const Btn = ({ label, onClick, className = "", variant = "secondary" }: any) => (
        <Button
            type="button"
            variant={variant}
            onClick={onClick}
            className={`h-10 text-lg font-semibold shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-primary/20 ${className}`}
        >
            {label}
        </Button>
    );

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[300px] p-3 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 gap-3">
                <DialogHeader className="p-0 space-y-0">
                    <DialogTitle className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-semibold">
                        <Calculator size={14} /> Calculadora
                    </DialogTitle>
                </DialogHeader>

                {/* Display Compact */}
                <div className="bg-white dark:bg-gray-800 px-3 py-2 rounded-lg shadow-inner border border-gray-200 dark:border-gray-700 text-right">
                    <div className="h-5 text-xs text-muted-foreground font-mono overflow-hidden flex justify-end items-center">
                        {history || <span className="opacity-0">.</span>}
                    </div>
                    <div className="text-2xl font-bold font-mono text-gray-800 dark:text-gray-100 overflow-x-auto whitespace-nowrap scrollbar-hide tracking-tight">
                        {display}
                    </div>
                </div>

                {/* Keypad Compressed */}
                <div className="grid grid-cols-4 gap-1.5">
                    <Btn label="C" onClick={handleClear} className="text-red-500 bg-red-50 hover:bg-red-100 text-base" />
                    <Btn label={<Eraser size={16} />} onClick={handleBackspace} className="text-gray-600" />
                    <Btn label="/" onClick={() => handleOperator("/")} className="text-blue-600 bg-blue-50 hover:bg-blue-100" />
                    <Btn label="*" onClick={() => handleOperator("*")} className="text-blue-600 bg-blue-50 hover:bg-blue-100" />

                    <Btn label="7" onClick={() => handleNumber("7")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="8" onClick={() => handleNumber("8")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="9" onClick={() => handleNumber("9")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="-" onClick={() => handleOperator("-")} className="text-blue-600 bg-blue-50 hover:bg-blue-100" />

                    <Btn label="4" onClick={() => handleNumber("4")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="5" onClick={() => handleNumber("5")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="6" onClick={() => handleNumber("6")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="+" onClick={() => handleOperator("+")} className="text-blue-600 bg-blue-50 hover:bg-blue-100" />

                    <Btn label="1" onClick={() => handleNumber("1")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="2" onClick={() => handleNumber("2")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="3" onClick={() => handleNumber("3")} variant="outline" className="bg-white hover:bg-gray-100" />
                    <Btn label="=" onClick={handleEqual} className="row-span-2 bg-blue-600 hover:bg-blue-700 text-white shadow-blue-200 h-auto" variant="default" />

                    <Btn label="0" onClick={() => handleNumber("0")} variant="outline" className="col-span-2 bg-white hover:bg-gray-100" />
                    <Btn label="." onClick={handleDot} variant="outline" className="bg-white hover:bg-gray-100" />
                </div>

                <Button
                    className="w-full mt-1 bg-green-600 hover:bg-green-700 text-white font-bold h-10 text-sm shadow-md shadow-green-100 uppercase tracking-wide"
                    onClick={handleConfirm}
                >
                    Confirmar Valor (Enter)
                </Button>
            </DialogContent>
        </Dialog>
    );
}

"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PrintButton({ label = "Imprimir", className }: { label?: string; className?: string }) {
  return (
    <Button type="button" variant="outline" className={cn("h-11 print:hidden", className)} onClick={() => window.print()}>
      <Printer className="h-4 w-4" aria-hidden="true" />
      {label}
    </Button>
  );
}

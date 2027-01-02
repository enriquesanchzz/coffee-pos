"use client";

import { useEffect, useRef, useState } from "react";
import { searchCodeCustomers as searchCodeCustomersAction } from "@/actions/discounts";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { withActionErrors } from "@/lib/action-result";
import { formatPhoneInput } from "@/lib/form-check";

const searchCodeCustomers = withActionErrors(searchCodeCustomersAction);

export type CodeCustomer = { id: string; name: string; phone?: string | null };

// De quién es un código "Cliente específico": solo esa persona lo puede usar.
export function CodeCustomerPicker({
  employeeId,
  value,
  onChange,
  disabled,
}: {
  employeeId: string;
  value: CodeCustomer | null;
  onChange: (customer: CodeCustomer | null) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CodeCustomer[]>([]);
  const [searching, setSearching] = useState(false);
  // Una respuesta vieja no pisa a una más nueva.
  const seq = useRef(0);
  useEffect(() => {
    const text = query.trim();
    const mine = ++seq.current;
    if (text.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      searchCodeCustomers({ employeeId, query: text })
        .then((found) => mine === seq.current && setResults(found))
        .catch(() => mine === seq.current && setResults([]))
        .finally(() => mine === seq.current && setSearching(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [query, employeeId]);

  if (value) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">Cliente</p>
        <div className="flex min-h-11 items-center justify-between gap-2 rounded-md border border-border pl-3" data-testid="cupon-cliente">
          <span className="min-w-0 break-words text-sm">
            <span className="font-medium">{value.name}</span>
            {value.phone && <span className="text-muted-foreground"> · {formatPhoneInput(value.phone)}</span>}
          </span>
          {!disabled && (
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => onChange(null)}>
              Cambiar
            </Button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="discount-customer">Cliente</Label>
      <Combobox
        id="discount-customer"
        value={null}
        disabled={disabled}
        placeholder="Busca por nombre o WhatsApp"
        emptyText={query.trim().length < 2 ? "Escribe su nombre o WhatsApp." : searching ? "Buscando…" : "Sin resultados."}
        onQueryChange={setQuery}
        options={results.map((c) => ({
          value: c.id,
          label: c.name,
          description: c.phone ? formatPhoneInput(c.phone) : undefined,
          // Lo filtra el servidor: aquí no se vuelve a descartar.
          keywords: query,
        }))}
        onChange={(id) => {
          const found = results.find((c) => c.id === id);
          if (found) onChange(found);
        }}
      />
      <span className="text-xs text-muted-foreground">Solo esta persona podrá usar el código.</span>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  importCustomers as importCustomersAction,
  previewCustomerImport as previewCustomerImportAction,
} from "@/actions/customer-cleanup";
import { withActionErrors } from "@/lib/action-result";
import type { ImportPlan } from "@/lib/customer-cleanup-shared";

const previewCustomerImport = withActionErrors(previewCustomerImportAction);
const importCustomers = withActionErrors(importCustomersAction);

const STATUS_LABEL = { nuevo: "Nuevo", existe: "Ya existe", error: "Error" } as const;

export function CustomerImport() {
  const router = useRouter();
  const notify = useToast();
  const [text, setText] = useState("");
  const [tags, setTags] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setText(await file.text());
    setPlan(null);
  }

  function preview() {
    setError(null);
    startTransition(async () => {
      try {
        setPlan(await previewCustomerImport({ text, tags }));
      } catch (err) {
        setPlan(null);
        setError(err instanceof Error ? err.message : "No se pudo leer el archivo.");
      }
    });
  }

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await importCustomers({ text, tags });
        notify(`Importados: ${r.created} nuevo(s), ${r.updated} actualizado(s).`);
        setPlan(null);
        setText("");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo importar.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Un archivo CSV (de Excel, Google Sheets o Numbers: “Guardar como CSV”) con una fila de encabezados. Se reconocen las columnas{" "}
        <strong>Nombre</strong> (obligatoria), Teléfono, Email, Cumpleaños (DD/MM/AAAA), Etiquetas y Domicilio.
      </p>
      <div className="flex flex-col gap-1">
        <Label htmlFor="import-file">Archivo</Label>
        <Input id="import-file" type="file" accept=".csv,text/csv,text/plain" onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="import-text">O pega aquí el contenido</Label>
        <Textarea
          id="import-text"
          rows={5}
          value={text}
          placeholder={"Nombre,Teléfono,Email,Cumpleaños\nMaría López,3411234567,maria@correo.com,21/05/1990"}
          onChange={(e) => {
            setText(e.target.value);
            setPlan(null);
          }}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="import-tags">Etiquetas para todos (opcional)</Label>
        <Input
          id="import-tags"
          value={tags}
          placeholder="ej. expo navidad"
          onChange={(e) => {
            setTags(e.target.value);
            setPlan(null);
          }}
        />
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <div>
        <Button variant="outline" onClick={preview} disabled={isPending || !text.trim()}>
          {isPending && !plan ? "Revisando…" : "Revisar antes de importar"}
        </Button>
      </div>

      {plan ? (
        plan.missingName ? (
          <Alert variant="error">No se encontró la columna Nombre en la primera fila.</Alert>
        ) : (
          <div className="flex flex-col gap-2" data-testid="import-preview">
            <p className="text-sm">
              <strong>{plan.counts.nuevo}</strong> nuevo(s) · <strong>{plan.counts.existe}</strong> ya existen (se les agregan etiquetas y
              datos que falten) · <strong>{plan.counts.error}</strong> con error (se saltan)
            </p>
            <div className="max-h-72 overflow-auto rounded-md border">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    <th className="px-2 py-1">Renglón</th>
                    <th className="px-2 py-1">Nombre</th>
                    <th className="px-2 py-1">Teléfono</th>
                    <th className="px-2 py-1">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.rows.map((row) => (
                    <tr key={row.line} className="border-t">
                      <td className="px-2 py-1">{row.line}</td>
                      <td className="px-2 py-1">{row.name || "—"}</td>
                      <td className="px-2 py-1">{row.phone ?? "—"}</td>
                      <td className={`px-2 py-1 ${row.status === "error" ? "text-destructive" : ""}`}>
                        {STATUS_LABEL[row.status]}
                        {row.status === "existe" ? `: ${row.existingName}` : ""}
                        {row.status === "error" ? `: ${row.error}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <Button onClick={save} disabled={isPending || plan.counts.nuevo + plan.counts.existe === 0}>
                {isPending ? "Importando…" : `Importar ${plan.counts.nuevo + plan.counts.existe} cliente(s)`}
              </Button>
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { invalidProps, type FieldErrors } from "@/lib/form-check";
import { PdpFieldError, PdpLabel, pdpInput } from "./pdp-field";

// Contraseña con botón para mostrarla (en el celular es fácil equivocarse).
export function PasswordField({
  id,
  label,
  value,
  onChange,
  errors,
  hint,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  errors: FieldErrors;
  hint?: string;
  autoComplete: "new-password" | "current-password";
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <PdpLabel htmlFor={id}>{label}</PdpLabel>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={128}
          required
          value={value}
          {...invalidProps(id, errors, hint ? `${id}-hint` : undefined)}
          onChange={(e) => onChange(e.target.value)}
          className={cn(pdpInput, "pr-14")}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-label="Mostrar contraseña"
          className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-pdp-ink"
        >
          {visible ? <EyeOff className="h-5 w-5" strokeWidth={2} aria-hidden="true" /> : <Eye className="h-5 w-5" strokeWidth={2} aria-hidden="true" />}
        </button>
      </div>
      <PdpFieldError id={`${id}-error`} live={false}>
        {errors[id]}
      </PdpFieldError>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-pdp-text-2">
          {hint}
        </p>
      )}
    </div>
  );
}

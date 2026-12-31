"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { invalidProps, type FieldErrors } from "@/lib/form-check";
import { PdpFieldError, PdpLabel, pdpBigInput } from "./pdp-field";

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
      <PdpLabel htmlFor={id} className="text-lg font-semibold">{label}</PdpLabel>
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
          className={cn(pdpBigInput, "pr-28")}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar contraseña" : "Ver contraseña"}
          className="absolute right-1.5 top-2 inline-flex h-11 items-center rounded-xl px-3 text-base font-semibold underline underline-offset-[3px]"
        >
          {visible ? "Ocultar" : "Ver"}
        </button>
      </div>
      <PdpFieldError id={`${id}-error`} live={false}>
        {errors[id]}
      </PdpFieldError>
      {hint && (
        <p id={`${id}-hint`} className="text-base text-pdp-text-2">
          {hint}
        </p>
      )}
    </div>
  );
}

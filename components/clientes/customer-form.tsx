"use client";

import { formatDate } from "@/lib/time";
import { SendCardWhatsApp, type CardSendResult } from "./send-card-whatsapp";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CustomerGender } from "@prisma/client";
import type { CustomerDetail } from "@/lib/customers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createCustomer as createCustomerAction, updateCustomer as updateCustomerAction } from "@/actions/customers";
import { toWhatsAppNumber } from "@/lib/utils";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { FieldError } from "@/components/ui/field-error";
import {
  collectErrors,
  emailProblem,
  errorSummary,
  focusFirstError,
  invalidProps,
  pastDateProblem,
  phoneProblem,
  requiredProblem,
  todayKey,
  withoutError,
  type FieldErrors,
} from "@/lib/form-check";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createCustomer = withActionErrors(createCustomerAction);
const updateCustomer = withActionErrors(updateCustomerAction);

const GENDER_OPTIONS: { value: CustomerGender | ""; label: string }[] = [
  { value: "", label: "Prefiere no decir" },
  { value: "FEMENINO", label: "Femenino" },
  { value: "MASCULINO", label: "Masculino" },
  { value: "OTRO", label: "Otro" },
];

export function CustomerForm({
  employeeId,
  customer,
  onSaved,
}: {
  employeeId: string;
  customer?: CustomerDetail;
  // Al guardar los cambios de uno que ya existe.
  onSaved?: () => void;
}) {
  const router = useRouter();
  const isEdit = Boolean(customer);
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [address, setAddress] = useState(customer?.address ?? "");
  const [birthDate, setBirthDate] = useState(customer?.birthDate?.slice(0, 10) ?? "");
  const [gender, setGender] = useState<CustomerGender | "">((customer?.gender as CustomerGender) ?? "");
  const [whatsappOptIn, setWhatsappOptIn] = useState(customer?.whatsappOptIn ?? false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isPending, startTransition] = useTransition();
  const notify = useToast();
  // Tras crear (no editar) un cliente nuevo, se queda en esta pantalla
  // para poder mandarle la tarjeta por WhatsApp antes de navegar.
  const [created, setCreated] = useState<{
    id: string;
    loyaltyCardCode: string;
    // "10%" o "$20 en compras desde $400"; null = no se regaló.
    welcomeLabel: string | null;
    welcomeCouponCode: string | null;
    welcomeExpiresAt: string | null;
    whatsapp: CardSendResult;
  } | null>(null);

  function handleSubmit() {
    setError(null);
    // S2: todos los campos a la vez, antes de ir al servidor.
    const errors = collectErrors({
      name: requiredProblem(name, "El nombre del cliente es obligatorio."),
      phone: phoneProblem(phone, { required: false }),
      email: emailProblem(email),
      birthDate: pastDateProblem(birthDate, "La fecha de nacimiento"),
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError(errorSummary(errors));
      focusFirstError(errors, ["name", "phone", "email", "birthDate"]);
      return;
    }
    startTransition(async () => {
      try {
        if (customer) {
          await updateCustomer({
            employeeId,
            customerId: customer.id,
            name,
            phone,
            email,
            address,
            // "" borra la fecha/género (updateCustomer es parcial).
            birthDate,
            gender: gender || null,
            whatsappOptIn,
          });
          router.refresh();
          notify("Cliente actualizado.");
          onSaved?.();
        } else {
          const result = await createCustomer({
            employeeId,
            name,
            phone,
            email,
            address: address || undefined,
            birthDate: birthDate || undefined,
            gender: gender || undefined,
            whatsappOptIn: whatsappOptIn && !!phone.trim(),
          });
          setCreated(result);
          notify("Cliente creado.");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el cliente.");
      }
    });
  }

  if (created) {
    const hasWhatsApp = !!toWhatsAppNumber(phone);

    return (
      <Card>
        <CardHeader>
          <CardTitle>Cliente creado</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {name} ya tiene su tarjeta de lealtad
            {created.welcomeLabel
              ? `. Su cupón de bienvenida de ${created.welcomeLabel} ya está activo${
                  created.welcomeExpiresAt ? ` hasta el ${formatDate(created.welcomeExpiresAt)}` : ""
                }.`
              : "."}
          </p>
          {hasWhatsApp ? (
            <SendCardWhatsApp
              customerId={created.id}
              phone={phone}
              loyaltyCardCode={created.loyaltyCardCode}
              welcomeCouponCode={created.welcomeCouponCode}
              initialResult={created.whatsapp}
              size="default"
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              No se capturó un teléfono válido — no se puede armar el link de WhatsApp.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => router.push(`/clientes/${created.id}`)}>
              Ver ficha del cliente
            </Button>
            <Button variant="outline" onClick={() => router.push("/clientes")}>
              Volver a Clientes
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const fields = (
    <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="name">Nombre</Label>
          <Input
            id="name"
            value={name}
            {...invalidProps("name", fieldErrors)}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((f) => withoutError(f, "name"));
            }}
          />
          <FieldError id="name-error" live={false}>{fieldErrors.name}</FieldError>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="phone">Teléfono</Label>
          <Input
            id="phone"
            type="tel"
            inputMode="tel"
            placeholder="10 dígitos"
            value={phone}
            {...invalidProps("phone", fieldErrors)}
            onChange={(e) => {
              setPhone(e.target.value);
              setFieldErrors((f) => withoutError(f, "phone"));
            }}
          />
          <FieldError id="phone-error" live={false}>{fieldErrors.phone}</FieldError>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={whatsappOptIn} onChange={(e) => setWhatsappOptIn(e.target.checked)} />
          <span>
            <span className="font-medium">Acepta recibir WhatsApp</span>
            <span className="block text-muted-foreground">
              Su tarjeta, avisos de pedidos, recordatorios y felicitaciones. Pregúntale antes de marcarlo.
            </span>
          </span>
        </label>
        <div className="flex flex-col gap-1">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={email}
            {...invalidProps("email", fieldErrors)}
            onChange={(e) => {
              setEmail(e.target.value);
              setFieldErrors((f) => withoutError(f, "email"));
            }}
          />
          <FieldError id="email-error" live={false}>{fieldErrors.email}</FieldError>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="address">Domicilio (opcional, para pedidos a domicilio)</Label>
          <Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="birthDate">Fecha de nacimiento (opcional)</Label>
          <Input
            id="birthDate"
            type="date"
            max={todayKey()}
            value={birthDate}
            {...invalidProps("birthDate", fieldErrors)}
            onChange={(e) => {
              setBirthDate(e.target.value);
              setFieldErrors((f) => withoutError(f, "birthDate"));
            }}
          />
          <FieldError id="birthDate-error" live={false}>{fieldErrors.birthDate}</FieldError>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gender">Género (opcional, solo para estadísticas)</Label>
          <Select
            id="gender"
            value={gender}
            onChange={(e) => setGender(e.target.value as CustomerGender | "")}
          >
            {GENDER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <Button onClick={handleSubmit} disabled={isPending}>
          {isPending ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear cliente"}
        </Button>
    </div>
  );
  // Al editar va en un diálogo que ya trae su título.
  if (isEdit) return fields;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos</CardTitle>
      </CardHeader>
      <CardContent>{fields}</CardContent>
    </Card>
  );
}

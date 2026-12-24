"use client";

import { Alert } from "@/components/ui/alert";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useEffect, useRef, useState, useTransition } from "react";
import type { SaleOrderType, DomicilioOrigen } from "@prisma/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { SendCardWhatsApp, type CardSendResult } from "@/components/clientes/send-card-whatsapp";
import {
  confirmWebCustomer as confirmWebCustomerAction,
  createCustomer as createCustomerAction,
  getCustomerLoyaltyChip as getCustomerLoyaltyChipAction,
  searchCustomers as searchCustomersAction,
} from "@/actions/customers";
import { cardCodeFromScan, loyaltyChipText, type CustomerLoyaltyChip } from "@/lib/pos-quick";
import type { CustomerOption } from "@/lib/customers";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { Combobox } from "@/components/ui/combobox";
import { Dialog } from "@/components/ui/dialog";
import { Check, ChevronDown, PawPrint, UserRound, X } from "lucide-react";
import { PetsEditor } from "@/components/clientes/pets-editor";
import { isBirthdayOn } from "@/lib/birthday-dates";
import { zonedDateKey } from "@/lib/time";
import { FieldError } from "@/components/ui/field-error";
import { useOrderCustomerStore } from "./order-customer-store";
import { DeliveryChargePicker } from "./delivery-charge-picker";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createCustomer = withActionErrors(createCustomerAction);
const searchCustomers = withActionErrors(searchCustomersAction);
const confirmWebCustomer = withActionErrors(confirmWebCustomerAction);
const getCustomerLoyaltyChip = withActionErrors(getCustomerLoyaltyChipAction);
// Igual que CUSTOMER_SEARCH_MIN_LENGTH en lib/customers.ts (solo servidor).
const CUSTOMER_SEARCH_MIN_LENGTH = 2;

// Selección/creación de cliente — vive en la comanda (CartPanel), debajo
// del selector de tipo de venta, en vez de estar escondida dentro del
// panel de cobro: para "A domicilio" en particular hace falta saber a
// quién entregarle desde que se arma la cuenta, no hasta que se va a
// cobrar. `domicilioAddress`/`domicilioOrigen` viven en el padre
// (CartPanel) porque CheckoutForm, un componente hermano, también los
// necesita al confirmar la venta.
export function CustomerPicker({
  employeeId,
  orderType,
  selectedCustomer,
  onSelectCustomer,
  domicilioAddress,
  onDomicilioAddressChange,
  domicilioOrigen,
  onDomicilioOrigenChange,
  allergenSuggestions = [],
  compact = false,
}: {
  employeeId: string;
  orderType: SaleOrderType;
  selectedCustomer: CustomerOption | null;
  onSelectCustomer: (customer: CustomerOption | null, verified?: boolean) => void;
  domicilioAddress: string;
  onDomicilioAddressChange: (value: string) => void;
  domicilioOrigen: DomicilioOrigen;
  onDomicilioOrigenChange: (value: DomicilioOrigen) => void;
  allergenSuggestions?: string[];
  // En la barra de la orden (arriba del catálogo): etiqueta solo para
  // lectores de pantalla y campo de 44 px, alineado con los demás.
  compact?: boolean;
}) {
  const [petsOpen, setPetsOpen] = useState(false);
  // "Hoy" en la zona de la sucursal; solo en el navegador (evita un
  // desfase de hidratación cerca de medianoche).
  const [todayKey, setTodayKey] = useState<string | null>(null);
  useEffect(() => setTodayKey(zonedDateKey(new Date())), []);
  // Lo que se teclea en el buscador — sirve para precargar "Crear X".
  const [customerQuery, setCustomerQuery] = useState("");
  // Resultados del servidor para lo tecleado (searchCustomers): el
  // navegador ya no recibe toda la base de clientes. Se pide 250 ms después
  // de la última tecla y una respuesta vieja no pisa a una más nueva.
  const [results, setResults] = useState<CustomerOption[]>([]);
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);
  useEffect(() => {
    const query = customerQuery.trim();
    const seq = ++searchSeq.current;
    if (query.length < CUSTOMER_SEARCH_MIN_LENGTH) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const found = await searchCustomers({ employeeId, query });
        if (seq !== searchSeq.current) return;
        setResults(found);
        // Código de "Mi tarjeta" (escaneado o tecleado) que coincide exacto:
        // se elige solo, ya verificado (es su tarjeta).
        const exact = found.filter((c) => c.loyaltyCode && c.loyaltyCode.toLowerCase() === query.toLowerCase());
        if (exact.length === 1) selectRef.current(exact[0], true);
      } catch {
        if (seq === searchSeq.current) setResults([]);
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [customerQuery, employeeId]);
  // El cliente elegido siempre está entre las opciones (para mostrar su
  // nombre en el campo aunque ya no esté en los resultados).
  // Puntos, nivel y cupones del cliente elegido (chip de la barra).
  const [loyalty, setLoyalty] = useState<CustomerLoyaltyChip | null>(null);
  const loyaltyCustomerId = selectedCustomer?.id ?? null;
  useEffect(() => {
    setLoyalty(null);
    if (!loyaltyCustomerId) return;
    let cancelled = false;
    getCustomerLoyaltyChip({ employeeId, customerId: loyaltyCustomerId })
      .then((chip) => {
        if (!cancelled) setLoyalty(chip);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [employeeId, loyaltyCustomerId]);
  const allCustomers =
    selectedCustomer && !results.some((c) => c.id === selectedCustomer.id) ? [selectedCustomer, ...results] : results;
  const notify = useToast();
  const customerVerified = useOrderCustomerStore((s) => s.customerVerified);
  const setCustomerVerified = useOrderCustomerStore((s) => s.setCustomerVerified);
  const domicilioError = useOrderCustomerStore((st) => st.domicilioError);
  const [justCreatedCustomer, setJustCreatedCustomer] = useState<{
    id: string;
    loyaltyCardCode: string;
    welcomeCouponCode: string | null;
    whatsapp: CardSendResult;
  } | null>(null);

  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newCustomerOptIn, setNewCustomerOptIn] = useState(false);
  const [newCustomerError, setNewCustomerError] = useState<string | null>(null);
  const [isCreatingCustomer, startCreatingCustomer] = useTransition();
  // Barra (compact): el cliente elegido es un chip de una fila; sus datos
  // (mascotas, registro web, tarjeta) se ven al expandirlo. Se abre solo
  // cuando hay algo que hacer ahí: confirmar un registro web o mandar la
  // tarjeta de un cliente recién creado.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const selectedId = selectedCustomer?.id ?? null;
  const needsAttention = !!selectedCustomer?.webPending || (!!justCreatedCustomer && justCreatedCustomer.id === selectedId);
  useEffect(() => {
    setDetailsOpen(needsAttention);
  }, [selectedId, needsAttention]);


  const selectRef = useRef<(customer: CustomerOption, verified?: boolean) => void>(() => {});
  function handleSelect(customer: CustomerOption, verified = false) {
    // Escanear el QR de la tarjeta escribe su código en el buscador.
    const byCard =
      !!customer.loyaltyCode && customerQuery.trim().toLowerCase() === customer.loyaltyCode.toLowerCase();
    onSelectCustomer(customer, verified || byCard);
    onDomicilioAddressChange(customer.address ?? "");
    setShowNewCustomerForm(false);
  }

  selectRef.current = handleSelect;

  function handleClear() {
    onSelectCustomer(null);
    onDomicilioAddressChange("");
    setCustomerQuery("");
    setJustCreatedCustomer(null);
  }

  function handleOpenNewCustomerForm() {
    setNewCustomerName(customerQuery.trim());
    setNewCustomerPhone("");
    setNewCustomerOptIn(false);
    setNewCustomerError(null);
    setShowNewCustomerForm(true);
  }

  function handleCreateCustomer() {
    setNewCustomerError(null);
    const name = newCustomerName.trim();
    if (!name) {
      setNewCustomerError("El nombre del cliente es obligatorio.");
      return;
    }
    // Domicilio necesita teléfono para coordinar la entrega. La dirección
    // se captura después, en el bloque de domicilio del cliente ya
    // seleccionado — así el alta rápida queda en dos campos.
    if (orderType === "DOMICILIO" && !newCustomerPhone.trim()) {
      setNewCustomerError("Para domicilio, el teléfono es obligatorio.");
      return;
    }
    startCreatingCustomer(async () => {
      try {
        const created = await createCustomer({
          employeeId,
          name,
          phone: newCustomerPhone.trim() || undefined,
          whatsappOptIn: newCustomerOptIn && !!newCustomerPhone.trim(),
        });
        const option: CustomerOption = {
          id: created.id,
          name,
          phone: newCustomerPhone.trim() || null,
          address: null,
          loyaltyCode: created.loyaltyCardCode,
          webPending: false,
          isWholesale: false,
          birthDate: null,
          gender: null,
          pets: [],
        };
        handleSelect(option, true);
        notify(`Cliente "${name}" creado y seleccionado.`);
        setJustCreatedCustomer({
          id: created.id,
          loyaltyCardCode: created.loyaltyCardCode,
          welcomeCouponCode: created.welcomeCouponCode,
          whatsapp: created.whatsapp,
        });
      } catch (err) {
        setNewCustomerError(err instanceof Error ? err.message : "No se pudo crear el cliente.");
      }
    });
  }

  // compact: la raíz es `contents` — buscador y detalles se vuelven
  // elementos de la fila de la barra (OrderBar): el buscador junto a la
  // mesa y los detalles en una línea completa abajo (basis-full).
  return (
    <div className={cn(compact ? "contents" : "flex flex-col gap-1")}>
      {compact && selectedCustomer ? (
        <CustomerChip
          customer={selectedCustomer}
          todayKey={todayKey}
          verified={customerVerified}
          onVerify={() => setCustomerVerified(true)}
          loyalty={loyalty}
          expanded={detailsOpen}
          onToggle={() => setDetailsOpen((v) => !v)}
          onClear={handleClear}
        />
      ) : null}
      {compact && selectedCustomer && orderType === "DOMICILIO" && domicilioError && (
        <FieldError id="domicilio-error" className="order-last mt-0 basis-full">
          {domicilioError}
        </FieldError>
      )}
      {compact && selectedCustomer ? null : (
      <div className={cn(compact ? "flex min-w-40 flex-1 flex-col" : "contents")}>
      <Label htmlFor="customer" className={cn(compact && "sr-only")}>
        Cliente {orderType === "DOMICILIO" ? "(obligatorio)" : "(opcional)"}
      </Label>
      <Combobox
        id="customer"
        placeholder={compact ? (orderType === "DOMICILIO" ? "Cliente (obligatorio)…" : "Buscar cliente…") : "Nombre, teléfono o tarjeta…"}
        value={selectedCustomer?.id ?? null}
        onChange={(id) => {
          const customer = allCustomers.find((c) => c.id === id);
          if (customer) handleSelect(customer);
        }}
        onQueryChange={(query) => {
          // El QR de "Mi tarjeta" trae el código; un enlace, la URL completa.
          setCustomerQuery(cardCodeFromScan(query));
          if (selectedCustomer && query) onSelectCustomer(null);
        }}
        options={allCustomers.map((c) => ({
          value: c.id,
          label: c.name,
          description: c.phone ? `· ${c.phone}` : undefined,
          // Teléfono también solo en dígitos, como lo busca el servidor.
          keywords: [c.phone, c.phone?.replace(/\D/g, ""), c.loyaltyCode].filter(Boolean).join(" "),
        }))}
        emptyText={
          customerQuery.trim().length < CUSTOMER_SEARCH_MIN_LENGTH
            ? "Escribe nombre, teléfono o tarjeta."
            : searching
              ? "Buscando…"
              : "Ningún cliente coincide."
        }
        action={{
          label: (query) => `+ Crear “${query}” como cliente nuevo`,
          onSelect: () => handleOpenNewCustomerForm(),
          // Mientras busca no se ofrece "Crear": un Enter rápido crearía un
          // duplicado de alguien que sí existe.
          showWhen: () => !searching,
        }}
        inputClassName={cn(compact && "h-11", orderType === "DOMICILIO" && !selectedCustomer && "border-destructive")}
      />
      {orderType === "DOMICILIO" && domicilioError && (
        <FieldError id="domicilio-error">
          {domicilioError}
        </FieldError>
      )}
      </div>
      )}
      {selectedCustomer && compact && detailsOpen && (
        <div id="cliente-detalle" className="order-last flex basis-full flex-wrap items-center gap-2">
          {loyalty && (loyalty.programs.length > 0 || loyalty.coupons > 0) && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="cliente-lealtad">
              {loyalty.programs.map((p) => (
                <span key={p.program}>
                  <span className="text-muted-foreground">{p.label}:</span> {p.points} pts
                  {p.tier && <span className="font-medium"> · {p.tier}</span>}
                </span>
              ))}
              {loyalty.coupons > 0 && (
                <span className="font-medium">
                  {loyalty.coupons} {loyalty.coupons === 1 ? "cupón vigente" : "cupones vigentes"} (se aplican al cobrar)
                </span>
              )}
            </p>
          )}
          <SelectedCustomerPets
            customer={selectedCustomer}
            todayKey={todayKey}
            onManagePets={() => setPetsOpen(true)}
          />
          {selectedCustomer.webPending && (
            <WebSignupConfirm
              employeeId={employeeId}
              customer={selectedCustomer}
              onConfirmed={(updated) => {
                onSelectCustomer(updated, true);
                setResults((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
              }}
            />
          )}
        </div>
      )}
      {selectedCustomer && !compact && (
        <div className="flex flex-col gap-1">
          <p className="text-sm">
            Cliente: <span className="font-semibold">{selectedCustomer.name}</span>{" "}
            <button
              type="button"
              onClick={handleClear}
              className={buttonVariants({ variant: "outline", size: "sm", className: "ml-1 h-11" })}
            >
              Quitar
            </button>
          </p>
          {!customerVerified && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" data-testid="confirmar-cliente">
              Pregúntale su nombre antes de usar sus cupones.
              <button
                type="button"
                onClick={() => setCustomerVerified(true)}
                className={buttonVariants({ variant: "outline", size: "sm", className: "h-11" })}
              >
                Sí, es {selectedCustomer.name.trim().split(/\s+/)[0]}
              </button>
            </p>
          )}
          <SelectedCustomerPets
            customer={selectedCustomer}
            todayKey={todayKey}
            onManagePets={() => setPetsOpen(true)}
          />
          {selectedCustomer.webPending && (
            <WebSignupConfirm
              employeeId={employeeId}
              customer={selectedCustomer}
              onConfirmed={(updated) => {
                onSelectCustomer(updated, true);
                setResults((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
              }}
            />
          )}
        </div>
      )}
      {selectedCustomer && (
        <Dialog open={petsOpen} onOpenChange={setPetsOpen} title={`Mascotas de ${selectedCustomer.name}`}>
          <PetsEditor
            employeeId={employeeId}
            customerId={selectedCustomer.id}
            pets={selectedCustomer.pets}
            allergenSuggestions={allergenSuggestions}
            onPetsChange={(pets) => {
              onSelectCustomer({ ...selectedCustomer, pets });
              setResults((prev) => prev.map((c) => (c.id === selectedCustomer.id ? { ...c, pets } : c)));
            }}
          />
        </Dialog>
      )}

      {compact && !detailsOpen ? null : justCreatedCustomer && justCreatedCustomer.id === selectedCustomer?.id ? (
        <SendCardWhatsApp
          className={cn(compact && "order-last basis-full w-fit")}
          customerId={justCreatedCustomer.id}
          phone={selectedCustomer?.phone ?? ""}
          loyaltyCardCode={justCreatedCustomer.loyaltyCardCode}
          welcomeCouponCode={justCreatedCustomer.welcomeCouponCode}
          initialResult={justCreatedCustomer.whatsapp}
        />
      ) : (
        // Cualquier cliente elegido: reenviarle su tarjeta (p. ej. quien
        // intentó registrarse en línea con un teléfono que ya estaba).
        selectedCustomer?.loyaltyCode &&
        selectedCustomer.phone && (
          <SendCardWhatsApp
            className={cn(compact && "order-last basis-full w-fit")}
            customerId={selectedCustomer.id}
            phone={selectedCustomer.phone}
            loyaltyCardCode={selectedCustomer.loyaltyCode}
            welcomeCouponCode={null}
          />
        )
      )}

      {showNewCustomerForm && (
        <div className={cn("mt-1 flex flex-col gap-2 rounded-md border border-border p-3", compact && "order-last mt-0 basis-full")}>
          <p className="text-sm font-medium">Cliente nuevo</p>
          <Input
            aria-label="Nombre del cliente nuevo"
            value={newCustomerName}
            onChange={(e) => setNewCustomerName(e.target.value)}
            placeholder="Nombre"
          />
          <Input
            aria-label="Teléfono del cliente nuevo"
            type="tel"
            value={newCustomerPhone}
            onChange={(e) => setNewCustomerPhone(e.target.value)}
            placeholder={orderType === "DOMICILIO" ? "Teléfono (obligatorio)" : "Teléfono (opcional)"}
          />
          {newCustomerPhone.trim() && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={newCustomerOptIn}
                onChange={(e) => setNewCustomerOptIn(e.target.checked)}
              />
              <span>Acepta recibir WhatsApp (su tarjeta, avisos y promociones)</span>
            </label>
          )}
          {newCustomerError && <Alert variant="error">{newCustomerError}</Alert>}
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={handleCreateCustomer} disabled={isCreatingCustomer}>
              {isCreatingCustomer ? "Creando…" : "Crear y seleccionar"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowNewCustomerForm(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {orderType === "DOMICILIO" && selectedCustomer && (
        <div
          className={cn(
            "flex gap-2 rounded-md border border-border p-3",
            compact ? "order-last basis-full flex-wrap items-end" : "mt-1 flex-col"
          )}
        >
          <p className={cn("text-sm", compact && "basis-full")}>
            <span className="text-muted-foreground">Teléfono:</span> {selectedCustomer.phone ?? "sin registrar"}
          </p>
          <div className={cn("flex flex-col gap-1", compact && "min-w-60 flex-1")}>
            <Label htmlFor="domicilio-address">Domicilio de entrega (obligatorio)</Label>
            <Input
              id="domicilio-address"
              value={domicilioAddress}
              onChange={(e) => onDomicilioAddressChange(e.target.value)}
              placeholder="Calle, número, colonia…"
              className={cn(compact && "h-11")}
            />
          </div>
          <DeliveryChargePicker compact={compact} />
          <div className={cn("flex flex-col gap-1", compact && "min-w-72 flex-1")}>
            <Label>¿Cómo llegó el pedido?</Label>
            <SegmentedControl
              label="¿Cómo llegó el pedido?"
              options={[
                { value: "TELEFONO" as const, label: "Teléfono del negocio" },
                { value: "APP" as const, label: "App de delivery" },
                { value: "WEB" as const, label: "Tienda en línea" },
              ]}
              value={domicilioOrigen}
              onChange={onDomicilioOrigenChange}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// Cliente que se registró en línea (patadeperro.club/registro): su cupón de
// bienvenida se activa hasta que quien atiende confirma que el teléfono es
// suyo — así inventar teléfonos en el sitio no da cupones.
function WebSignupConfirm({
  employeeId,
  customer,
  onConfirmed,
}: {
  employeeId: string;
  customer: CustomerOption;
  onConfirmed: (customer: CustomerOption) => void;
}) {
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const lastDigits = customer.phone?.slice(-4) ?? "";

  return (
    <div className="flex basis-full flex-col gap-2 rounded-md border border-primary/40 bg-primary/10 p-3 text-sm">
      <p>
        <span className="font-semibold">Se registró en línea.</span> Pregúntale su teléfono: debe terminar en{" "}
        <span className="font-mono font-semibold">{lastDigits}</span>. Al confirmarlo se activa su cupón de bienvenida.
      </p>
      {error && <Alert variant="error">{error}</Alert>}
      <Button
        type="button"
        className="h-11 w-fit"
        disabled={isPending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const updated = await confirmWebCustomer({ employeeId, customerId: customer.id });
              onConfirmed(updated);
              notify("Teléfono confirmado: su cupón de bienvenida ya está activo.");
            } catch (err) {
              setError(err instanceof Error ? err.message : "No se pudo confirmar.");
            }
          });
        }}
      >
        {isPending ? "Confirmando…" : "Confirmar teléfono"}
      </Button>
    </div>
  );
}

// Mascotas del cliente elegido (con sus alergias, para tenerlas a la vista
// al armar la cuenta) y aviso de cumpleaños de hoy.
function SelectedCustomerPets({
  customer,
  todayKey,
  onManagePets,
}: {
  customer: CustomerOption;
  todayKey: string | null;
  onManagePets: () => void;
}) {
  const birthdays = todayKey
    ? [
        ...(isBirthdayOn(customer.birthDate, todayKey) ? [`¡Hoy es el cumpleaños de ${customer.name}!`] : []),
        ...customer.pets.filter((p) => isBirthdayOn(p.birthDate, todayKey)).map((p) => `¡Hoy cumple ${p.name}!`),
      ]
    : [];
  return (
    <div className="flex flex-wrap items-center gap-1">
      {birthdays.map((text) => (
        <p key={text} className="text-xs font-medium">
          🎂 {text}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-1">
        {customer.pets.map((pet) => (
          <span
            key={pet.id}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
              pet.allergies.length > 0 ? "border-warning/50 bg-warning-muted text-foreground" : "border-border"
            )}
          >
            <PawPrint className="h-3 w-3" aria-hidden />
            {pet.name}
            {pet.allergies.length > 0 && ` · alergias: ${pet.allergies.join(", ")}`}
          </span>
        ))}
        <button
          type="button"
          onClick={onManagePets}
          className={buttonVariants({ variant: "outline", size: "sm", className: "h-11" })}
        >
          {customer.pets.length > 0 ? `Mascotas (${customer.pets.length})` : "+ Mascota"}
        </button>
      </div>
    </div>
  );
}

// Cliente elegido en la barra de la orden: una fila (nombre, cumpleaños,
// mascotas, registro web) + "Sí, es …" mientras no se confirme + quitar.
function CustomerChip({
  customer,
  todayKey,
  verified,
  onVerify,
  loyalty,
  expanded,
  onToggle,
  onClear,
}: {
  customer: CustomerOption;
  todayKey: string | null;
  verified: boolean;
  onVerify: () => void;
  loyalty: CustomerLoyaltyChip | null;
  expanded: boolean;
  onToggle: () => void;
  onClear: () => void;
}) {
  const birthday =
    !!todayKey &&
    (isBirthdayOn(customer.birthDate, todayKey) || customer.pets.some((p) => isBirthdayOn(p.birthDate, todayKey)));
  const petAllergies = customer.pets.some((p) => p.allergies.length > 0);
  const firstName = customer.name.trim().split(/\s+/)[0];
  // basis-52: con el botón "N nuevos" de pedidos en línea, la barra de la
  // orden sigue en una fila a 1440 px (el chip crece con flex-1).
  return (
    <div className="flex min-w-0 flex-1 basis-52 items-center gap-1" data-testid="cliente-chip-fila">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls="cliente-detalle"
        data-testid="cliente-chip"
        title={`Cliente: ${customer.name}`}
        className="flex h-11 min-w-0 flex-1 items-center gap-1.5 overflow-hidden rounded-full border border-primary/40 bg-primary/10 px-2.5 text-left text-sm hover:bg-primary/15"
      >
        <UserRound className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <span className="sr-only">Cliente: </span>
        <span className="min-w-[3rem] truncate font-semibold">{customer.name}</span>
        {birthday && (
          <span aria-label="Cumpleaños hoy" title="Cumpleaños hoy">
            🎂
          </span>
        )}
        {customer.pets.length > 0 && (
          <span
            className={cn(
              "inline-flex flex-shrink-0 items-center gap-0.5 rounded-full px-1.5 text-xs",
              petAllergies ? "bg-warning-muted text-foreground" : "text-muted-foreground"
            )}
            title={petAllergies ? "Mascota con alergias" : "Mascotas"}
          >
            <PawPrint className="h-3 w-3" aria-hidden="true" />
            {customer.pets.length}
            {petAllergies && <span className="font-medium"> · alergias</span>}
          </span>
        )}
        {customer.webPending && (
          <span className="flex-shrink-0 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">Registro web</span>
        )}
        {customer.isWholesale && (
          <span className="flex-shrink-0 rounded-full border px-1.5 text-xs font-medium" data-testid="chip-mayorista">
            Mayorista
          </span>
        )}
        {loyaltyChipText(loyalty) && (
          // Lo primero que se recorta si no cabe (el detalle los muestra completos).
          <span className="min-w-0 shrink-[4] truncate text-xs text-muted-foreground" data-testid="chip-puntos">
            ★ {loyaltyChipText(loyalty)}
          </span>
        )}
        {!!loyalty?.coupons && (
          <span
            className="flex-shrink-0 rounded-full bg-success px-1.5 text-xs font-medium text-success-foreground"
            title="Cupones vigentes: se aplican al cobrar"
            data-testid="chip-cupones"
          >
            {loyalty.coupons} {loyalty.coupons === 1 ? "cupón" : "cupones"}
          </span>
        )}
        <ChevronDown
          className={cn("ml-auto h-4 w-4 flex-shrink-0 transition-transform", expanded && "rotate-180")}
          aria-hidden="true"
        />
        <span className="sr-only">{expanded ? "Ocultar datos del cliente" : "Ver datos del cliente"}</span>
      </button>
      {!verified && (
        <span data-testid="confirmar-cliente" className="flex-shrink-0">
          <button
            type="button"
            onClick={onVerify}
            // El nombre ya se ve en el chip: aquí basta "Sí, es" (el nombre
            // accesible lo incluye completo).
            aria-label={`Sí, es ${firstName}`}
            title={`Pregúntale su nombre antes de usar sus cupones. ¿Es ${firstName}?`}
            className={buttonVariants({ variant: "outline", size: "sm", className: "h-11 gap-1 whitespace-nowrap px-2.5" })}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            Sí, es
          </button>
        </span>
      )}
      <button
        type="button"
        onClick={onClear}
        aria-label="Quitar cliente"
        title="Quitar cliente"
        className={buttonVariants({ variant: "ghost", size: "sm", className: "h-11 w-11 flex-shrink-0 px-0" })}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

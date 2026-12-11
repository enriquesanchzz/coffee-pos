import { loginWithPin } from "@/actions/session";
import { tooManyAttemptsText } from "@/lib/settings-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function LoginForm({
  error,
  businessName,
  lockMinutes,
  forSale = false,
  titleAs = "h1",
}: {
  error?: string;
  businessName: string;
  lockMinutes: number;
  // PIN por venta: la sesión sigue abierta, solo se pregunta quién atiende
  // la siguiente venta.
  forSale?: boolean;
  // h2 cuando va como capa sobre el POS (que ya tiene su h1).
  titleAs?: "h1" | "h2";
}) {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle as={titleAs}>{forSale ? "¿Quién atiende esta venta?" : `${businessName} — Entrar`}</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={loginWithPin} className="flex flex-col gap-4">
          {forSale && <input type="hidden" name="venta" value="1" />}
          <div className="flex flex-col gap-1">
            <Label htmlFor="pin">PIN o tarjeta de empleado</Label>
            {/* Sin pattern ni límite de 6: el lector de la tarjeta escribe
                aquí su código ("E-…") y Enter. */}
            <Input
              id="pin"
              name="pin"
              type="password"
              inputMode="numeric"
              maxLength={40}
              autoComplete="off"
              aria-invalid={error === "pin" || error === "vacio" || undefined}
              aria-describedby={error ? "pin-error" : undefined}
              autoFocus
              placeholder="Escribe tu PIN"
            />
          </div>
          {error === "vacio" && (
            <p id="pin-error" role="alert" className="text-sm text-destructive">Escribe tu PIN.</p>
          )}
          {error === "pin" && (
            <p id="pin-error" role="alert" className="text-sm text-destructive">PIN o tarjeta no reconocidos. Intenta de nuevo.</p>
          )}
          {error === "sesion" && (
            <p id="pin-error" role="alert" className="text-sm text-destructive">Tu sesión expiró. Vuelve a ingresar tu PIN.</p>
          )}
          {error === "bloqueado" && (
            <p id="pin-error" role="alert" className="text-sm text-destructive">
              {tooManyAttemptsText(lockMinutes)}
            </p>
          )}
          <Button type="submit">Entrar</Button>
          <p className="text-xs text-muted-foreground">
            {forSale
              ? "Teclea tu PIN o pasa tu tarjeta: la venta queda a tu nombre."
              : "Teclea tu PIN o pasa tu tarjeta de empleado. Para entrar a Administración se usa email y password."}
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

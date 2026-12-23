import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMfaPending } from "@/lib/session";
import { verifyAdminMfa } from "@/actions/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Verificación en dos pasos" };

// Segundo paso del login de Administración (actions/session.ts verifyAdminMfa).
export default async function VerificarPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await getMfaPending())) redirect("/administracion/login?error=sesion");
  const { error } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle as="h1">Verificación en dos pasos</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={verifyAdminMfa} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="code">Código de tu app de autenticación</Label>
              <Input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={20}
                placeholder="123456"
              />
              <p className="text-xs text-muted-foreground">
                Abre Google Authenticator (o la app que usaste) y escribe los 6 números. Si no tienes el teléfono, usa
                uno de tus códigos de respaldo (por ejemplo ABCDE-FGH23).
              </p>
            </div>
            {error === "codigo" && (
              <p role="alert" className="text-sm text-destructive">
                Código incorrecto o ya usado. Espera el siguiente y vuelve a intentar.
              </p>
            )}
            <Button type="submit">Verificar</Button>
            <p className="text-xs text-muted-foreground">
              ¿Perdiste el teléfono y los códigos de respaldo? Otro administrador puede quitarte la verificación en
              Empleados.
            </p>
            <Link href="/administracion/login" className={buttonVariants({ variant: "outline" })}>
              ← Volver
            </Link>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

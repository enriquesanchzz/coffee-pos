import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getAdminSessionId, mfaSetupRequired } from "@/lib/session";
import { remainingRecoveryCodes } from "@/lib/mfa";
import { describeUserAgent } from "@/lib/user-agent";
import { formatDateTime } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ConfiguracionLayout } from "@/components/configuracion/configuracion-layout";
import { Alert } from "@/components/ui/alert";
import { MfaCard, SessionsCard } from "@/components/administracion/my-account";

export const metadata: Metadata = { title: "Mi cuenta" };

// Mi cuenta: verificación en dos pasos y sesiones de Administración abiertas
// del administrador que tiene la sesión (actions/account.ts).
export default async function MiCuentaPage({ searchParams }: { searchParams: Promise<{ activar?: string }> }) {
  const employee = await requireAdminPage("/administracion/mi-cuenta");
  const [{ activar }, currentId, sessions, remaining, mustSetup, branch] = await Promise.all([
    searchParams,
    getAdminSessionId(),
    prisma.adminSession.findMany({
      where: { employeeId: employee.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
    }),
    remainingRecoveryCodes(employee.id),
    mfaSetupRequired(employee),
    prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { requireAdminMfa: true } }),
  ]);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ConfiguracionLayout>
        <div>
          <h2 className="text-lg font-semibold">Mi cuenta</h2>
          <p className="text-sm text-muted-foreground">
            {employee.name}
            {employee.email ? ` · ${employee.email}` : ""}. Protege tu acceso a Administración y revisa dónde está abierta
            tu sesión.
          </p>
        </div>
        {(mustSetup || activar) && !employee.totpEnabledAt && (
          <Alert variant="warning">
            {mustSetup
              ? "Configuración → Seguridad exige verificación en dos pasos. Actívala para seguir usando Administración."
              : "Activa la verificación en dos pasos para proteger tu cuenta."}
          </Alert>
        )}
        <MfaCard
          enabled={Boolean(employee.totpEnabledAt)}
          enabledAt={employee.totpEnabledAt ? formatDateTime(employee.totpEnabledAt) : null}
          remainingCodes={remaining}
          required={branch?.requireAdminMfa ?? false}
        />
        <SessionsCard
          sessions={sessions.map((s) => ({
            id: s.id,
            device: describeUserAgent(s.userAgent),
            ip: s.ip,
            mfa: s.mfa,
            createdAt: formatDateTime(s.createdAt),
            lastSeenAt: formatDateTime(s.lastSeenAt),
            current: s.id === currentId,
          }))}
        />
      </ConfiguracionLayout>
    </AuthenticatedShell>
  );
}

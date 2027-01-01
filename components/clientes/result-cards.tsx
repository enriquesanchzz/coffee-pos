import { formatCurrency } from "@/lib/utils";

// Qué resultó de los mensajes mandados: cuántos, cuántos compraron y cuánto.
export function ResultCards({
  sentLabel,
  sent,
  boughtLabel,
  bought,
  revenue,
  note,
  testId,
}: {
  sentLabel: string;
  sent: number;
  boughtLabel: string;
  bought: number;
  revenue: number;
  note: string;
  testId: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-[1.5fr_1fr_1fr]" data-testid={testId}>
        <div className="rounded-2xl bg-nav-active px-4 py-3 text-nav-active-foreground max-md:col-span-2">
          <dt className="text-sm font-medium">{sentLabel}</dt>
          <dd className="text-3xl font-bold tabular-nums">{sent}</dd>
        </div>
        <div className="min-w-0 rounded-2xl bg-card px-4 py-3">
          <dt className="text-sm">{boughtLabel}</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {bought} de {sent}
          </dd>
        </div>
        <div className="min-w-0 rounded-2xl bg-card px-4 py-3">
          <dt className="text-sm">Vendido</dt>
          <dd className="break-words text-2xl font-semibold tabular-nums">{formatCurrency(revenue)}</dd>
        </div>
      </dl>
      <p className="px-1 text-sm text-muted-foreground">{note}</p>
    </div>
  );
}

// Aviso de que WhatsApp manda solo.
export function AutoNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl bg-success-muted px-4 py-3 text-base">{children}</p>;
}

export function SectionTitle({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="px-1">
      <h2 className="text-base font-semibold">{children}</h2>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

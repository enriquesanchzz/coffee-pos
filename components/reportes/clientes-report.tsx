import type { CustomerDemographics } from "@/lib/customers";
import { pluralize } from "@/lib/utils";
import { BarList } from "./charts";
import { ReportCard, ReportStat, ReportStats } from "./report-parts";

export function ClientesReport({ demographics }: { demographics: CustomerDemographics }) {
  const bars = (rows: { name: string; count: number }[]) =>
    rows.map((r) => ({ key: r.name, name: r.name, value: r.count, figure: pluralize(r.count, "cliente") }));
  return (
    <>
      <h2 className="sr-only">Clientes</h2>
      <ReportStats className="md:grid-cols-1">
        <ReportStat main label="Clientes registrados" value={demographics.totalCustomers.toLocaleString("es-MX")} />
      </ReportStats>
      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard title="Por edad">
          <BarList label="Clientes por edad" emptyText="Todavía no hay clientes." items={bars(demographics.byAgeBucket.map((r) => ({ name: r.bucket, count: r.count })))} />
        </ReportCard>
        <ReportCard title="Por género">
          <BarList label="Clientes por género" emptyText="Todavía no hay clientes." items={bars(demographics.byGender.map((r) => ({ name: r.label, count: r.count })))} />
        </ReportCard>
      </div>
    </>
  );
}

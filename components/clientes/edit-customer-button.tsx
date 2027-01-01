"use client";

import { useState } from "react";
import { primaryActionClass } from "@/components/layout/module-classes";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { CustomerDetail } from "@/lib/customers";
import { CustomerForm } from "./customer-form";

export function EditCustomerButton({ employeeId, customer }: { employeeId: string; customer: CustomerDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" className={primaryActionClass} onClick={() => setOpen(true)}>
        Editar cliente
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="Editar cliente">
        <CustomerForm employeeId={employeeId} customer={customer} onSaved={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

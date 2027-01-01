"use client";

import { useEffect, useState } from "react";
import { ReminderSettingsForm } from "@/components/configuracion/reminder-settings-form";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { BusinessSettings } from "@/lib/settings-shared";

// Días y textos de los recordatorios. Ajustes llega con el ancla y los abre.
const HASH = "#ajustes-recordatorios";

export function EditMessagesButton({ settings }: { settings: BusinessSettings }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (window.location.hash === HASH) setOpen(true);
  }, []);
  function change(next: boolean) {
    setOpen(next);
    if (!next && window.location.hash === HASH) window.history.replaceState(null, "", window.location.pathname);
  }
  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => change(true)}>
        Editar mensajes
      </Button>
      <Dialog open={open} onOpenChange={change} title="Editar mensajes" className="max-w-2xl">
        <ReminderSettingsForm initial={settings} />
      </Dialog>
    </>
  );
}

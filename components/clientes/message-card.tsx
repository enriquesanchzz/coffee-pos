"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

// Un mensaje por mandar: a quién, por qué, el texto completo y qué hacer.
export function MessageCard({
  testId,
  name,
  customerId,
  phone,
  reason,
  message,
  skipLabel = "Omitir",
  onSkip,
  sendLabel,
  sendHref,
  onSend,
}: {
  testId: string;
  name: string;
  customerId: string | null;
  phone?: string;
  reason: string;
  message: string;
  skipLabel?: string;
  onSkip: () => void;
  sendLabel: string;
  sendHref: string | null;
  onSend: () => void;
}) {
  return (
    <li data-testid={testId} className="flex flex-col gap-3 rounded-2xl bg-card p-4">
      <div className="break-words">
        <p className="text-base font-semibold">
          {customerId ? (
            <Link href={`/clientes/${customerId}`} className="underline-offset-4 hover:underline">
              {name}
            </Link>
          ) : (
            name
          )}
          {phone && <span className="font-normal text-muted-foreground"> · {phone}</span>}
        </p>
        <p className="text-sm text-muted-foreground">{reason}</p>
      </div>
      <p className="whitespace-pre-line break-words rounded-2xl rounded-tl-sm bg-success-muted px-4 py-3 text-base">{message}</p>
      <div className="mt-auto flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="ghost" className="min-h-11 text-base" onClick={onSkip}>
          {skipLabel}
        </Button>
        {sendHref ? (
          <a href={sendHref} target="_blank" rel="noopener noreferrer" onClick={onSend} className={buttonVariants({ className: "min-h-11 text-base" })}>
            {sendLabel}
          </a>
        ) : (
          <span className="text-sm text-muted-foreground">Sin teléfono</span>
        )}
      </div>
    </li>
  );
}

export const messageListClass = "grid items-stretch gap-3 lg:grid-cols-2";

import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cleanDrawerReason,
  drawerPulse,
  isLocalPrinterHost,
  isPrinterQueueName,
  parseCashDrawerSettings,
} from "../../lib/cash-drawer-shared";
import { sendToNetworkPrinter, sendToPrinterQueue } from "../../lib/cash-drawer-transport";

test("pulso ESC/POS por pin 2 o pin 5", () => {
  assert.deepEqual([...drawerPulse(0)], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
  assert.deepEqual([...drawerPulse(1)], [0x1b, 0x70, 0x01, 0x19, 0xfa]);
});

test("solo impresoras de la red local", () => {
  for (const ok of ["192.168.1.50", "10.0.0.9", "172.20.3.4", "127.0.0.1", "epson-tm.local", "ticketera"]) assert.ok(isLocalPrinterHost(ok), ok);
  for (const bad of ["8.8.8.8", "172.32.0.1", "192.169.1.1", "999.168.1.1", "example.com", "evil.local.example.com", ""]) assert.ok(!isLocalPrinterHost(bad), bad);
  assert.ok(isPrinterQueueName("EPSON_TM_T20III"));
  assert.ok(!isPrinterQueueName("EPSON TM"));
  assert.ok(!isPrinterQueueName("x; rm -rf /"));
});

test("configuración", () => {
  assert.deepEqual(parseCashDrawerSettings({ mode: "APAGADO" }), {
    mode: "APAGADO",
    host: null,
    port: 9100,
    queue: null,
    pin: 0,
    openOnCash: true,
  });
  assert.throws(() => parseCashDrawerSettings({ mode: "RED", host: "" }), /IP de la impresora/);
  assert.throws(() => parseCashDrawerSettings({ mode: "RED", host: "8.8.8.8" }), /red del negocio/);
  assert.throws(() => parseCashDrawerSettings({ mode: "RED", host: "192.168.1.5", port: 70000 }), /puerto/);
  assert.deepEqual(parseCashDrawerSettings({ mode: "RED", host: " 192.168.1.5 ", port: "9100", pin: 1, openOnCash: false, queue: "x" }), {
    mode: "RED",
    host: "192.168.1.5",
    port: 9100,
    queue: null,
    pin: 1,
    openOnCash: false,
  });
  assert.throws(() => parseCashDrawerSettings({ mode: "USB", queue: "Mi impresora" }), /sin espacios/);
  assert.equal(parseCashDrawerSettings({ mode: "USB", queue: "TM_T20", host: "192.168.1.5" }).host, null);
  assert.throws(() => parseCashDrawerSettings({ mode: "X" }), /cómo está conectado/);
});

test("motivo para abrir a mano", () => {
  assert.throws(() => cleanDrawerReason("  "), /para qué abres/);
  assert.equal(cleanDrawerReason("  dar   cambio "), "dar cambio");
  assert.throws(() => cleanDrawerReason("x".repeat(121)), /muy largo/);
});

test("manda el pulso a una impresora en red", async () => {
  const received: Buffer[] = [];
  const server = createServer((socket) => socket.on("data", (d) => received.push(d)));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  await sendToNetworkPrinter("127.0.0.1", port, drawerPulse(0));
  await new Promise((r) => setTimeout(r, 50));
  server.close();
  assert.deepEqual([...Buffer.concat(received)], [...drawerPulse(0)]);
  // Puerto cerrado: error claro.
  await assert.rejects(sendToNetworkPrinter("127.0.0.1", port, drawerPulse(0)), /rechazó la conexión/);
});

test("manda el pulso a la cola de impresión (lp -o raw)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cajon-"));
  const out = join(dir, "out.bin");
  const args = join(dir, "args.txt");
  const fake = join(dir, "lp");
  writeFileSync(fake, `#!/bin/sh\necho "$@" > "${args}"\ncat > "${out}"\n[ "$2" = "MALA" ] && { echo "lp: The printer or class does not exist." >&2; exit 1; }\nexit 0\n`);
  chmodSync(fake, 0o755);
  const before = process.env.CASH_DRAWER_LP;
  process.env.CASH_DRAWER_LP = fake;
  try {
    await sendToPrinterQueue("TM_T20", drawerPulse(1));
    assert.equal(readFileSync(args, "utf8").trim(), "-d TM_T20 -o raw");
    assert.deepEqual([...readFileSync(out)], [...drawerPulse(1)]);
    await assert.rejects(sendToPrinterQueue("MALA", drawerPulse(0)), /does not exist/);
  } finally {
    if (before === undefined) delete process.env.CASH_DRAWER_LP;
    else process.env.CASH_DRAWER_LP = before;
  }
});

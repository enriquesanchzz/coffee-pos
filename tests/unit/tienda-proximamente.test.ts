import { test } from "node:test";
import assert from "node:assert/strict";
import { launchCountdownParts, launchInputs, parseLaunchAt, storeComingSoon, storeOpenNow } from "../../lib/store-launch";
import { setAppTimeZone } from "../../lib/time";

setAppTimeZone("America/Mexico_City");
const LAUNCH = Date.UTC(2027, 0, 4, 6); // 4 ene 2027 00:00 en CDMX (UTC-6)

test("antes de la fecha: próximamente y cerrada aunque esté encendida", () => {
  const state = { onlineStoreEnabled: true, storeLaunchAt: LAUNCH };
  assert.equal(storeComingSoon(state, LAUNCH - 1), true);
  assert.equal(storeOpenNow(state, LAUNCH - 1), false);
  assert.equal(storeComingSoon(state, LAUNCH), false);
  assert.equal(storeOpenNow(state, LAUNCH), true, "abre sola en el instante");
});

test("sin fecha manda el interruptor; apagada no abre al llegar la fecha", () => {
  assert.equal(storeOpenNow({ onlineStoreEnabled: true, storeLaunchAt: null }), true);
  assert.equal(storeComingSoon({ storeLaunchAt: null }), false);
  assert.equal(storeOpenNow({ onlineStoreEnabled: false, storeLaunchAt: LAUNCH }, LAUNCH + 1), false);
});

test("la fecha se captura en la zona del negocio", () => {
  assert.equal(parseLaunchAt("2027-01-04", "").getTime(), LAUNCH);
  assert.equal(parseLaunchAt("2027-01-04", "09:30").getTime(), LAUNCH + 9.5 * 3600_000);
  assert.deepEqual(launchInputs(LAUNCH + 9.5 * 3600_000), { date: "2027-01-04", time: "09:30" });
  assert.deepEqual(launchInputs(null), { date: "", time: "" });
  assert.throws(() => parseLaunchAt("4/1/2027", ""), /Elige la fecha/);
  assert.throws(() => parseLaunchAt("2027-01-04", "25:00"), /HH:MM/);
});

test("cuenta regresiva en días, horas, minutos y segundos", () => {
  assert.deepEqual(launchCountdownParts(((10 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000 + 999), { days: 10, hours: 3, minutes: 4, seconds: 5 });
  assert.deepEqual(launchCountdownParts(-5000), { days: 0, hours: 0, minutes: 0, seconds: 0 });
});

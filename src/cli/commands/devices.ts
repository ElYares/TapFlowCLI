import type { Command } from "commander";

import { detectDevices, type DeviceListing } from "../../core/device-detector.js";
import { out } from "../format.js";

export function registerDevices(program: Command): void {
  program
    .command("devices")
    .description("lista dispositivos fisicos y emuladores con udid, tipo y estado")
    .option("--json", "emite la lista como JSON estructurado", false)
    .option("--only <type>", "physical | emulator (filtra por tipo)")
    .action(async (opts: { json: boolean; only?: string }) => {
      let devices = await detectDevices();
      if (opts.only === "physical" || opts.only === "emulator") {
        devices = devices.filter((d) => d.type === opts.only);
      }

      if (opts.json) {
        out(JSON.stringify({ devices: devices.map(toJson) }, null, 2));
        return;
      }

      out("tapflow devices\n");
      if (devices.length === 0) {
        out("  (sin dispositivos)  conecta uno por USB o arranca un emulador.");
        return;
      }

      out(`  ${"ID / SERIAL".padEnd(24)} ${"TIPO".padEnd(10)} ${"ESTADO".padEnd(13)} ETIQUETA`);
      out(`  ${"-".repeat(24)} ${"-".repeat(10)} ${"-".repeat(13)} ${"-".repeat(26)}`);
      for (const d of devices) {
        out(
          `  ${d.id.padEnd(24)} ${d.type.padEnd(10)} ${d.status.padEnd(13)} ${d.label ?? ""}`,
        );
      }

      const ready = devices.filter((d) => d.status === "device").length;
      const offline = devices.filter((d) => d.status === "offline").length;
      out(`\n${devices.length} dispositivo(s) (${ready} listo(s) · ${offline} sin arrancar)`);
      const firstReady = devices.find((d) => d.status === "device");
      if (firstReady) out(`Tip: usa el id en 'tf run --device ${firstReady.id}'.`);
    });
}

function toJson(d: DeviceListing): Record<string, unknown> {
  return {
    id: d.id,
    type: d.type,
    status: d.status,
    ...(d.label ? { label: d.label } : {}),
    ...(d.avd ? { avd: d.avd } : {}),
  };
}

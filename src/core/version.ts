/** Parsea "v22.14.0" / "22.14.0" -> [22,14,0]. null si no parsea. */
export function parseVersion(input: string): [number, number, number] | null {
  const match = input.trim().match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function gte(v: [number, number, number], min: [number, number, number]): boolean {
  for (let i = 0; i < 3; i++) {
    const a = v[i] as number;
    const b = min[i] as number;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

/**
 * Verifica el rango de Node soportado por Appium 3:
 * `^20.19.0 || ^22.12.0 || >=24.0.0` (ver docs/02-entorno-android-linux.md).
 */
export function isSupportedNode(version: string): boolean {
  const v = parseVersion(version);
  if (!v) return false;
  const [major] = v;
  if (major === 20) return gte(v, [20, 19, 0]);
  if (major === 22) return gte(v, [22, 12, 0]);
  if (major >= 24) return true;
  // 21 y 23 (impares no-LTS) y < 20.19 quedan fuera.
  return false;
}

/** npm >= 10. */
export function isSupportedNpm(version: string): boolean {
  const v = parseVersion(version);
  return v ? (v[0] as number) >= 10 : false;
}

/** Appium 3.x. */
export function isAppium3(version: string): boolean {
  const v = parseVersion(version);
  return v ? (v[0] as number) >= 3 : false;
}

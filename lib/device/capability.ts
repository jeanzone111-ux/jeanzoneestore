/**
 * Lightweight client device capability probe (SSOT for low-end device guards).
 *
 * Used to skip non-essential heavy overlays (seasonal particle effects) on
 * low-end phones, data-saver connections and reduced-motion users. Never
 * throws — every signal is optional and read defensively.
 */

export interface DeviceCapability {
  /** Approximate RAM in GB from `navigator.deviceMemory` when available. */
  memoryGb: number | null;
  /** Logical CPU cores from `navigator.hardwareConcurrency` when available. */
  cores: number | null;
  saveData: boolean;
  reducedMotion: boolean;
  /** True when heavy ambient animation should be skipped. */
  lowPower: boolean;
}

type ExtendedNavigator = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
  } catch {
    return false;
  }
}

export function detectDeviceCapability(): DeviceCapability {
  if (typeof navigator === 'undefined') {
    return { memoryGb: null, cores: null, saveData: false, reducedMotion: false, lowPower: false };
  }

  const nav = navigator as ExtendedNavigator;
  const memoryGb =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null;
  const cores =
    typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
      ? nav.hardwareConcurrency
      : null;
  const saveData = nav.connection?.saveData === true;
  const reducedMotion = prefersReducedMotion();

  // Devices with <= 2 GB RAM or <= 2 cores (and data-saver users) skip ambient
  // particle overlays entirely so the main thread stays free for scrolling.
  const lowPower =
    saveData ||
    reducedMotion ||
    (memoryGb !== null && memoryGb <= 2) ||
    (cores !== null && cores <= 2);

  return { memoryGb, cores, saveData, reducedMotion, lowPower };
}

export function isLowPowerDevice(): boolean {
  return detectDeviceCapability().lowPower;
}

/**
 * NIS Connect provider registry and connection state machine. Client-safe, no I/O.
 *
 * Research (2026-12-12, rechecked): neither the official СУШ/SMS (sms.<city>.nis.edu.kz) nor
 * Senim (nisuralsk.help) publishes an API, OAuth/OpenID Connect or terms that allow a
 * third-party gateway. Senim itself asks for the school ИИН + password or a copied
 * session cookie, which NIS Pulse must never receive. So real sources have no adapter
 * for the official system, and Senim's adapter only runs with endpoints Senim gives us:
 * until then both stay "awaiting permission".
 */
export type ProviderId = "manual" | "import" | "demo" | "official_nis" | "senim";

export type ProviderInfo = {
  id: ProviderId;
  /** "stored": saved in the student's account (Mode A). "transient": memory only (Mode B). */
  retention: "stored" | "transient";
  /** A permitted, working adapter exists in this build. */
  implemented: boolean;
  /** Needs the internet to fetch. Import and demo run fully on the device. */
  needsNetwork: boolean;
  /** Real school data: needs the owner's written permission before it can ever be enabled. */
  realSchoolData: boolean;
};

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  manual: { id: "manual", retention: "stored", implemented: true, needsNetwork: false, realSchoolData: false },
  import: { id: "import", retention: "transient", implemented: true, needsNetwork: false, realSchoolData: false },
  demo: { id: "demo", retention: "transient", implemented: true, needsNetwork: false, realSchoolData: false },
  official_nis: { id: "official_nis", retention: "transient", implemented: false, needsNetwork: true, realSchoolData: true },
  // Adapter exists (OAuth + PKCE in the browser, src/lib/connect/senim.ts) but needs Senim's endpoints and consent.
  senim: { id: "senim", retention: "transient", implemented: true, needsNetwork: true, realSchoolData: true },
};

/** Mode B providers, in the order the student sees them. */
export const CONNECT_PROVIDER_IDS = ["official_nis", "senim", "import", "demo"] as const;
export type ConnectProviderId = (typeof CONNECT_PROVIDER_IDS)[number];

export type ConnectSettingsView = {
  enabled: boolean;
  demoEnabled: boolean;
  importEnabled: boolean;
  officialEnabled: boolean;
  senimEnabled: boolean;
  pauseNote: string | null;
};

export const DEFAULT_SETTINGS: ConnectSettingsView = { enabled: true, demoEnabled: true, importEnabled: true, officialEnabled: false, senimEnabled: false, pauseNote: null };

export type Availability = "available" | "awaiting_permission" | "disabled";

/**
 * A provider is usable only when the module is on, the admin switch is on and, for real
 * school data, a permitted adapter exists AND the deploy-time flag NIS_CONNECT_REAL_DATA=1 is set.
 */
export function providerAvailability(id: ConnectProviderId, s: ConnectSettingsView, realDataFlag: boolean, configured: Partial<Record<ConnectProviderId, boolean>> = {}): Availability {
  if (!s.enabled) return "disabled";
  const p = PROVIDERS[id];
  const adminOn = { official_nis: s.officialEnabled, senim: s.senimEnabled, import: s.importEnabled, demo: s.demoEnabled }[id];
  if (p.realSchoolData) return p.implemented && configured[id] === true && realDataFlag && adminOn ? "available" : "awaiting_permission";
  return adminOn ? "available" : "disabled";
}

/** Every state the Mode B screen can show. There is no fake "connected" state. */
export type ConnectState =
  | "not_connected"
  | "awaiting_permission"
  | "connecting"
  | "fetching"
  | "ready"
  | "expired"
  | "unavailable"
  | "offline"
  | "disabled";

export type ConnectEvent =
  | { type: "connect" }
  | { type: "fetch" }
  | { type: "success" }
  | { type: "empty" }
  | { type: "fail"; reason: "unavailable" | "expired" }
  | { type: "offline" }
  | { type: "online" }
  | { type: "disconnect" }
  | { type: "timeout" };

/** Pure transition function; the UI clears transient data whenever it leaves "ready". */
export function nextState(state: ConnectState, availability: Availability, e: ConnectEvent, needsNetwork: boolean): ConnectState {
  if (availability === "disabled") return "disabled";
  if (availability === "awaiting_permission") return "awaiting_permission";
  switch (e.type) {
    case "disconnect":
      return "not_connected";
    case "offline":
      return needsNetwork ? "offline" : state;
    case "online":
      return state === "offline" ? "not_connected" : state;
    case "timeout":
      return state === "ready" ? "expired" : state;
    case "connect":
      return needsNetwork && state === "offline" ? "offline" : "connecting";
    case "fetch":
      return state === "connecting" || state === "ready" || state === "expired" || state === "not_connected" ? "fetching" : state;
    case "success":
      return state === "fetching" ? "ready" : state;
    case "empty":
      return state === "fetching" ? "not_connected" : state;
    case "fail":
      return e.reason;
  }
}

/** Transient Mode B data is dropped after this much inactivity (session expiry). */
export const CONNECT_IDLE_MS = 30 * 60_000;

/** Outcome codes the anonymous stats accept (mirrors app.connect_bump). */
export const CONNECT_OUTCOMES = ["ok", "empty", "offline", "disabled", "unavailable", "expired", "saved_manual", "error"] as const;
export type ConnectOutcome = (typeof CONNECT_OUTCOMES)[number];

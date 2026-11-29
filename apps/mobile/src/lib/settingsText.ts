// The words of the settings sheet's rows, in the form the web's Devices page writes them
// (settings/DevicesPanel.tsx and lib/desktopBridge.ts describeDesktopUpdate). A phrase the web also
// has is kept as the web has it, in one place here so a change on the web is one edit here.
// React Native-free.
import type { MobileAppInfo } from "@maru/shared";
import { INSTALL_HEADLINE } from "./apkUpdate.logic.ts";
import { formatWhen } from "../../../web/src/components/settings/parts.logic.ts";

/** The Disconnect confirmation (DevicesPanel.tsx RemoveDialog detail; the app's first screen is "Connect to maru"). */
export const DISCONNECT_DETAIL = "The server deletes this device's token and the app returns to the connect screen. Connect again from the web to use it later.";
/** The "Other devices" row's description. */
export const OTHER_DEVICES = "Manage devices in maru on the web, in a browser";
/** The App row's check button. */
export const CHECK_FOR_UPDATES = "Check for updates";

export type AppUpdateState =
  | { status: "idle" }
  | { status: "disabled" }
  | { status: "checking" }
  | { status: "up-to-date" }
  /** The server's update has another runtime version than this app: OTA cannot reach it (apkUpdate.logic.ts). */
  | { status: "needs-install" }
  | { status: "downloading" }
  | { status: "restarting" }
  | { status: "error"; message: string };

/** "maru 0.1.5", or just "maru" when no version is known. */
const maruVersion = (version: string | null): string => (version ? `maru ${version}` : "maru");

/** One line for the App row: the version and where the update check stands. */
export function describeAppUpdate(state: AppUpdateState, version: string | null): string {
  const head = maruVersion(version);
  switch (state.status) {
    case "idle":
      return head;
    case "disabled":
      return `${head}, auto update off: this build does not take updates`;
    case "checking":
      return `${head}, checking`;
    case "up-to-date":
      return `${head}, up to date`;
    case "needs-install":
      return `${head}, ${INSTALL_HEADLINE.charAt(0).toLowerCase()}${INSTALL_HEADLINE.slice(1)}`;
    case "downloading":
      return `${head}, downloading`;
    case "restarting":
      return `${head}, downloaded, restarting`;
    case "error":
      return `${head}, check failed: ${state.message}`;
  }
}

/** Whether the update row's button waits (a check or a download is on its way). */
export function updateBusy(state: AppUpdateState): boolean {
  return state.status === "checking" || state.status === "downloading" || state.status === "restarting";
}

/** The App row's status line: where the running JavaScript came from, or null when the app cannot say. */
export function describeRunning(embeddedLaunch: boolean, updateId: string | null | undefined): string | null {
  if (embeddedLaunch) return "Running the bundle inside the APK";
  return updateId ? `Running update ${updateId.slice(0, 8)}` : null;
}

/** The Update row's description, as the web's Android app section writes the server's update. */
export function describeServerUpdate(update: MobileAppInfo["update"] | undefined): string {
  if (!update) return "No OTA update";
  return `${update.version ? `${update.version}, ` : ""}signed ${formatWhen(Date.parse(update.createdAt))}, id ${update.id.slice(0, 8)}, runtime ${update.runtimeVersion.slice(0, 12)}`;
}

/** The APK row's description: this app's APK, as the web writes the server's (only the parts the app knows). */
export function describeApk(apkVersion: string | null, runtime: string | null): string {
  const parts = [apkVersion, runtime ? `runtime ${runtime.slice(0, 12)}` : null].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Version not reported";
}

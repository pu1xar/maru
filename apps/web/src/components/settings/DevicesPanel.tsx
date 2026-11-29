// The settings screen's 기기 page (DESIGN.md 2d, 2e): pair a phone with a QR code or a desktop app
// with a link and a short code, list the paired devices and cut one off, and download the Android
// and desktop apps. Inside the desktop app (window.maruDesktop) the page shows this device and the
// app's own update instead of device management, which a device token cannot reach. Drawn with the
// settings rows (settingsLayout.tsx, after T3 Code) and the app's T3 dialog parts.
import { DEVICES_SETTINGS_PATH, type DesktopAppInfo, type DesktopArtifact, type DeviceInfo, type DeviceKind, type DeviceList, type MaruDesktopBridge, type MobileAppInfo, type PairingClaimed, type PairingOffer } from "@maru/shared";
import { CheckIcon, CopyIcon, DownloadIcon, ExternalLinkIcon, LaptopIcon, RotateCwIcon, SmartphoneIcon, TriangleAlertIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, describeError } from "~/projectsApi";
import { APK_PATH, desktopDownloadPath, fetchDesktopApp, fetchDevices, fetchMobileApp, isLoopbackServer, pairingStreamPath, readPairingProblem, removeDevice } from "~/lib/devicesApi";
import { desktopBridge, describeDesktopUpdate, useDesktopUpdate } from "~/lib/desktopBridge";
import { formatSize, formatWhen } from "./parts";
import { SettingsPageContainer, SettingsRow, SettingsSection, useRestoreFocus } from "./settingsLayout";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogAction,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { QRCodeSvg } from "../ui/qr-code";
import { Spinner } from "../ui/spinner";

/** A server read: loading, its value, or why it failed. Each list on the page has its own. */
type Loaded<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "error"; error: string };

/** Why a read failed; a server without the device routes (an older release) answers 404. */
function readError(e: unknown): string {
  return e instanceof ApiError && e.status === 404 ? "This server has no device support (404)" : describeError(e);
}

const KIND_LABEL: Record<DeviceKind, string> = { android: "Android", desktop: "Desktop" };

/** How long the pairing dialog waits for the server's code before it says the server is not answering. */
const PAIRING_WAIT_MS = 10_000;

/** One server read with its own sequence: an answer to an older read (overtaken by a retry) is dropped. */
function useRead<T>(read: () => Promise<T>): [Loaded<T>, () => void] {
  const [value, setValue] = useState<Loaded<T>>({ state: "loading" });
  const seq = useRef(0);
  const reload = useCallback(() => {
    const mine = ++seq.current;
    read().then(
      (v) => mine === seq.current && setValue({ state: "ok", value: v }),
      (e: unknown) => mine === seq.current && setValue({ state: "error", error: readError(e) }),
    );
  }, [read]);
  const retry = useCallback(() => {
    setValue({ state: "loading" });
    reload();
  }, [reload]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the page reads the server's lists once when it opens
  useEffect(() => reload(), [reload]);
  return [value, retry];
}

export function DevicesPanel() {
  const bridge = desktopBridge();
  const [app, retryApp] = useRead(fetchMobileApp);
  const [desktop, retryDesktop] = useRead(fetchDesktopApp);
  return (
    <SettingsPageContainer>
      {bridge ? <ThisDesktopSection bridge={bridge} /> : <DevicesSection />}

      <SettingsSection title="Desktop app">
        {desktop.state === "loading" ? <SettingsRow title="Loading" /> : null}
        {desktop.state === "error" ? <ReadFailed error={desktop.error} onRetry={retryDesktop} /> : null}
        {desktop.state === "ok" ? <DesktopRows info={desktop.value} /> : null}
      </SettingsSection>

      <SettingsSection title="Android app">
        {app.state === "loading" ? <SettingsRow title="Loading" /> : null}
        {app.state === "error" ? <ReadFailed error={app.error} onRetry={retryApp} /> : null}
        {app.state === "ok" ? <AppRows app={app.value} /> : null}
      </SettingsSection>
    </SettingsPageContainer>
  );
}

/** The browser's device management: the list, removing one, and pairing a new phone or desktop app. */
function DevicesSection() {
  const [devices, retryDevices] = useRead<DeviceList>(fetchDevices);
  const [pairing, setPairing] = useState<DeviceKind | null>(null);
  const [removing, setRemoving] = useState<DeviceInfo | null>(null);
  const focus = useRestoreFocus("[data-connect-device]");
  const list = devices.state === "ok" ? devices.value.devices : [];
  // An older server does not say; it is taken as on, and the dialog reads the reason if it is not.
  const pairingOff = devices.state === "ok" && devices.value.pairingAvailable === false;
  return (
    <SettingsSection
      title="Connected devices"
      headerAction={
        <div className="flex gap-1.5">
          <Button
            size="xs"
            variant="outline"
            data-connect-device=""
            disabled={pairingOff}
            onClick={(event) => {
              focus.remember(event.currentTarget);
              setPairing("android");
            }}
          >
            <SmartphoneIcon />
            Connect Android
          </Button>
          <Button
            size="xs"
            variant="outline"
            data-connect-device=""
            disabled={pairingOff}
            onClick={(event) => {
              focus.remember(event.currentTarget);
              setPairing("desktop");
            }}
          >
            <LaptopIcon />
            Connect desktop
          </Button>
        </div>
      }
    >
      {devices.state === "loading" ? <SettingsRow title="Loading" /> : null}
      {devices.state === "error" ? <ReadFailed error={devices.error} onRetry={retryDevices} /> : null}
      {pairingOff ? (
        <SettingsRow
          title={
            <span className="inline-flex items-center gap-2">
              <TriangleAlertIcon className="size-3.5 text-warning-foreground" />
              Connecting devices is off
            </span>
          }
          description="The server has no device port, so apps cannot connect. Set MARU_DEVICE_PORT (for example 8025) in the server's environment and restart maru. To reach it from outside this computer, also put an HTTPS tunnel on that port and set MARU_DEVICE_URL to its address (see the README, Android app)"
          control={
            <Button size="xs" variant="outline" onClick={retryDevices}>
              <RotateCwIcon />
              Check again
            </Button>
          }
        />
      ) : null}
      {devices.state === "ok" && list.length === 0 ? (
        <SettingsRow
          title="No connected devices"
          description={
            pairingOff ? undefined : (
              <>
                To connect a phone:
                <ol className="mt-1 list-decimal ps-4">
                  <li>Install the Android app (see Android app below)</li>
                  <li>Press Connect Android</li>
                  <li>Scan the QR code in the app</li>
                </ol>
                A desktop app connects the same way with Connect desktop
              </>
            )
          }
        />
      ) : null}
      {list.map((d) => (
        <SettingsRow
          key={d.id}
          title={d.name}
          description={`${KIND_LABEL[d.kind ?? "android"]}, connected ${formatWhen(d.createdAt)}, last used ${d.lastUsedAt ? formatWhen(d.lastUsedAt) : "never"}`}
          control={
            <Button
              size="xs"
              variant="outline"
              onClick={(event) => {
                focus.remember(event.currentTarget);
                setRemoving(d);
              }}
            >
              Disconnect
            </Button>
          }
        />
      ))}
      <PairingDialog kind={pairing} finalFocus={focus.finalFocus} onClose={() => setPairing(null)} onPaired={retryDevices} />
      <RemoveDialog
        device={removing}
        finalFocus={focus.finalFocus}
        title={removing ? `Disconnect ${removing.name}?` : ""}
        detail="This device's token is blocked at once and open connections are closed. Pair it again to use it later."
        onClose={() => setRemoving(null)}
        run={async () => {
          await removeDevice(removing!.id);
          retryDevices();
        }}
      />
    </SettingsSection>
  );
}

/**
 * Inside the desktop app: this device, the app's own version and update, and unpairing. The
 * device list and pairing stay behind Google sign-in (the web in a browser).
 */
function ThisDesktopSection({ bridge }: { bridge: MaruDesktopBridge }) {
  const update = useDesktopUpdate();
  const [device, setDevice] = useState<{ name: string; server: string } | null>(null);
  const [unpairing, setUnpairing] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the shell knows the device; read once
  useEffect(() => {
    void bridge.getDevice().then(setDevice, () => setDevice(null));
  }, [bridge]);
  const busy = update?.status === "checking" || update?.status === "downloading" || update?.status === "disabled";
  return (
    <SettingsSection title="This device">
      <SettingsRow
        title={device?.name ?? "Loading"}
        description={device ? `desktop, server ${device.server}` : undefined}
        control={
          <Button size="xs" variant="outline" onClick={() => setUnpairing(true)}>
            Disconnect
          </Button>
        }
      />
      <SettingsRow
        title={
          update?.status === "error" ? (
            <span className="inline-flex items-center gap-2">
              <TriangleAlertIcon className="size-3.5 text-destructive-foreground" />
              App update failed
            </span>
          ) : update?.status === "downloaded" ? (
            <span className="inline-flex items-center gap-2">
              <CheckIcon className="size-3.5 text-success-foreground" />
              App update ready
            </span>
          ) : (
            "App"
          )
        }
        description={
          update?.status === "error" ? (
            <span className="text-destructive-foreground">{describeDesktopUpdate(update, bridge.version)}</span>
          ) : (
            describeDesktopUpdate(update, bridge.version)
          )
        }
        control={
          update?.status === "downloaded" ? (
            <Button size="xs" variant="outline" onClick={() => void bridge.installUpdate()}>
              <RotateCwIcon />
              Restart to update
            </Button>
          ) : (
            <Button size="xs" variant="outline" disabled={busy} onClick={() => void bridge.checkForUpdate()}>
              {update?.status === "checking" ? <Spinner className="size-3.5" /> : update?.status === "error" ? <RotateCwIcon /> : null}
              {update?.status === "error" ? "Retry" : "Check for updates"}
            </Button>
          )
        }
      />
      <SettingsRow
        title="Other devices"
        description="Manage devices in maru on the web, in a browser"
        control={
          bridge.openInBrowser ? (
            <Button size="xs" variant="outline" onClick={() => void bridge.openInBrowser?.(DEVICES_SETTINGS_PATH)}>
              <ExternalLinkIcon />
              Open in browser
            </Button>
          ) : undefined
        }
      />
      <RemoveDialog
        device={unpairing ? { id: "", name: device?.name ?? "" } : null}
        title="Disconnect this device?"
        detail="The server deletes this device's token and the app returns to the connect screen. Connect again from the web to use it later."
        onClose={() => setUnpairing(false)}
        run={() => bridge.unpair()}
      />
    </SettingsSection>
  );
}

/** A list the server did not give (T3's archived-thread error row): what failed, and a retry. */
function ReadFailed(props: { error: string; onRetry: () => void }) {
  return (
    <SettingsRow
      title={
        <span className="inline-flex items-center gap-2">
          <TriangleAlertIcon className="size-3.5 text-warning-foreground" />
          Could not load
        </span>
      }
      description={props.error}
      control={
        <Button size="xs" variant="outline" onClick={props.onRetry}>
          <RotateCwIcon />
          Reload
        </Button>
      }
    />
  );
}

/** What each downloadable file is, and what its first start asks of the user. */
function artifactTitle(a: DesktopArtifact): string {
  if (a.platform === "win32") return "Windows";
  return a.arch === "arm64" ? "Mac (Apple silicon)" : "Mac (Intel)";
}

const FIRST_START: Record<DesktopArtifact["platform"], string> = {
  darwin: "Open the dmg and move the app to the Applications folder. If macOS blocks it on first open, press Open Anyway in System Settings, Privacy & Security.",
  win32: "Run the installer. If Windows shows a PC protection window, press More info, then Run anyway.",
};

function DesktopRows({ info }: { info: DesktopAppInfo }) {
  const build = info.build;
  if (!build) return <SettingsRow title="No desktop app build" />;
  // The install files; the Mac zip is what an installed app updates itself from.
  const files = build.artifacts.filter((a) => a.format !== "zip");
  return (
    <>
      {files.map((a) => (
        <SettingsRow
          key={a.file}
          title={artifactTitle(a)}
          description={`${build.version}, built ${formatWhen(Date.parse(build.builtAt))}, ${formatSize(a.size)}`}
          status={FIRST_START[a.platform]}
          control={
            <Button size="xs" variant="outline" render={<a href={desktopDownloadPath(a.file)} download={a.file} />}>
              <DownloadIcon />
              Download
            </Button>
          }
        />
      ))}
    </>
  );
}

function AppRows({ app }: { app: MobileAppInfo }) {
  const { apk, update } = app;
  const stale = apk && update && apk.runtimeVersion !== update.runtimeVersion;
  return (
    <>
      <SettingsRow
        title="Install file (APK)"
        description={apk ? `${apk.version ? `Version ${apk.version}, ` : ""}built ${formatWhen(Date.parse(apk.builtAt))}, ${formatSize(apk.size)}` : "No APK build"}
        status={
          stale ? (
            <span className="inline-flex items-start gap-1.5 text-warning-foreground">
              <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
              <span>This APK is older than the update below, so phones that install it cannot take the update. Build and download a new APK</span>
            </span>
          ) : undefined
        }
        control={
          apk ? (
            <Button size="xs" variant="outline" render={<a href={APK_PATH} download={apk.file} />}>
              <DownloadIcon />
              Download APK
            </Button>
          ) : null
        }
      />
      <SettingsRow
        title="Update for installed apps"
        description={
          update ? (
            <span title={`Update id ${update.id}, runtime ${update.runtimeVersion}`}>
              {update.version ? `Version ${update.version}, ` : ""}published {formatWhen(Date.parse(update.createdAt))}. Installed apps take it from this server
            </span>
          ) : (
            "No update published"
          )
        }
      />
    </>
  );
}

type PairingState =
  | { phase: "connecting" }
  | { phase: "open"; offer: PairingOffer }
  | { phase: "claimed"; device: DeviceInfo }
  | { phase: "failed"; error: string };

/**
 * Holds the pairing stream open while the dialog is open: the server's code works only that long,
 * and once. Closing the dialog closes the stream and so the code. A phone reads the QR; a desktop
 * app takes the link (pasted, or opened on this computer) or the server address and short code.
 *
 * A stream that does not open gets its reason read (the server's 503 says the device port is off),
 * and a server that stops answering ends the wait after PAIRING_WAIT_MS; both end in a Retry.
 */
function PairingDialog(props: { kind: DeviceKind | null; finalFocus: () => HTMLElement | boolean; onClose: () => void; onPaired: () => void }) {
  const { kind, onPaired } = props;
  const [state, setState] = useState<PairingState>({ phase: "connecting" });
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [attempt, setAttempt] = useState(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the event stream is the pairing code's lifetime
  useEffect(() => {
    if (!kind) return;
    setState({ phase: "connecting" });
    setCopy("idle");
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const startTimer = () => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        if (!live) return;
        es.close();
        setState({ phase: "failed", error: "The server is not answering. It may have stopped or restarted" });
      }, PAIRING_WAIT_MS);
    };
    const stopTimer = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const es = new EventSource(pairingStreamPath(kind));
    startTimer();
    es.addEventListener("code", (e) => {
      stopTimer();
      setState({ phase: "open", offer: JSON.parse((e as MessageEvent<string>).data) as PairingOffer });
    });
    es.addEventListener("claimed", (e) => {
      // Closed before the server ends the stream, so EventSource does not reconnect for a new code.
      stopTimer();
      es.close();
      setState({ phase: "claimed", device: (JSON.parse((e as MessageEvent<string>).data) as PairingClaimed).device });
      onPaired();
    });
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        // The server refused the stream; its answer has the reason, which an EventSource cannot show.
        stopTimer();
        void readPairingProblem(kind).then((why) => live && setState({ phase: "failed", error: why ?? "The server could not open pairing" }));
      } else {
        setState({ phase: "connecting" });
        startTimer();
      }
    };
    return () => {
      live = false;
      stopTimer();
      es.close();
    };
  }, [kind, onPaired, attempt]);

  const copyLink = (text: string) => {
    navigator.clipboard.writeText(text).then(() => setCopy("copied"), () => setCopy("failed"));
  };
  const desktop = kind === "desktop";
  const loopback = state.phase === "open" && isLoopbackServer(state.offer.server);

  return (
    <Dialog open={kind !== null} onOpenChange={(next) => !next && props.onClose()}>
      <DialogPopup className="sm:max-w-md" finalFocus={props.finalFocus}>
        <DialogHeader>
          <DialogTitle>{desktop ? "Connect desktop app" : "Connect new device"}</DialogTitle>
          <DialogDescription>
            {state.phase === "claimed"
              ? "The device is connected. You can close this window"
              : desktop
                ? "On this computer, press Open in the app on this computer. On another computer, type the server address and code on the app's connect screen. The code works once, while this window is open."
                : "Scan the QR in the maru app, or paste the link in it. The code works once, while this window is open."}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col items-center gap-3">
          {state.phase === "connecting" ? (
            <div className="flex h-60 items-center gap-2 text-sm text-muted-foreground">
              <Spinner size="sm" />
              Creating code
            </div>
          ) : null}
          {state.phase === "failed" ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-6 text-center">
              <TriangleAlertIcon className="size-6 text-warning-foreground" />
              <p className="max-w-sm text-sm text-pretty">{state.error}</p>
              <Button size="xs" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
                <RotateCwIcon />
                Retry
              </Button>
            </div>
          ) : null}
          {state.phase === "claimed" ? (
            <div className="flex h-60 flex-col items-center justify-center gap-2 text-sm">
              <CheckIcon className="size-8 text-success-foreground" />
              <span>{state.device.name} connected</span>
            </div>
          ) : null}
          {loopback ? (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/8 px-3 py-2 text-xs text-pretty text-warning-foreground">
              <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
              <span>
                This address only works on this computer, so {desktop ? "an app on another computer" : "a phone"} cannot use it. Open maru from the address the {desktop ? "other computer" : "phone"} can reach, or set MARU_DEVICE_URL to that address and restart maru
              </span>
            </p>
          ) : null}
          {state.phase === "open" && desktop ? (
            <>
              <div className="flex w-full flex-col gap-1 rounded-xl border border-border px-4 py-3">
                <span className="text-xs text-muted-foreground">Server address</span>
                <span className="font-mono text-sm break-all select-all">{state.offer.server}</span>
                <span className="mt-2 text-xs text-muted-foreground">Code</span>
                <span className="font-mono text-2xl tracking-wider select-all" data-short-code="">
                  {state.offer.shortCode}
                </span>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="xs" variant="outline" render={<a href={state.offer.link} />}>
                  <LaptopIcon />
                  Open in the app on this computer
                </Button>
                <Button size="xs" variant="outline" onClick={() => copyLink(state.offer.link)}>
                  {copy === "copied" ? <CheckIcon /> : <CopyIcon />}
                  {copy === "copied" ? "Copied" : "Copy link"}
                </Button>
              </div>
            </>
          ) : null}
          {state.phase === "open" && !desktop ? (
            <>
              <div className={loopback ? "rounded-xl bg-white p-3 opacity-40" : "rounded-xl bg-white p-3"}>
                <QRCodeSvg value={state.offer.link} size={224} level="M" title="Pairing QR" />
              </div>
              <p className="text-center text-xs text-muted-foreground">
                Server <span className="font-mono">{state.offer.server}</span>
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="xs" variant="outline" onClick={() => copyLink(state.offer.link)}>
                  {copy === "copied" ? <CheckIcon /> : <CopyIcon />}
                  {copy === "copied" ? "Copied" : "Copy link"}
                </Button>
                <Button size="xs" variant="outline" render={<a href={state.offer.link} />}>
                  <SmartphoneIcon />
                  Open in the app on this phone
                </Button>
              </div>
            </>
          ) : null}
          {state.phase === "open" && copy === "failed" ? (
            <div role="alert" className="flex w-full flex-col gap-1 text-xs">
              <span className="text-destructive-foreground">The browser did not allow copying. Select the link and copy it</span>
              <span className="rounded-md border border-border px-2 py-1 font-mono break-all select-all">{state.offer.link}</span>
            </div>
          ) : null}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<DialogAction variant="outline" />}>{state.phase === "claimed" ? "Close" : "Cancel"}</DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** A confirm for cutting a device off: the web's 끊기, or the desktop app unpairing itself. */
function RemoveDialog(props: { device: Pick<DeviceInfo, "id" | "name"> | null; finalFocus?: () => HTMLElement | boolean; title: string; detail: string; onClose: () => void; run: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.run();
      props.onClose();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={props.device !== null} onOpenChange={(next) => !next && !busy && props.onClose()}>
      <DialogPopup className="sm:max-w-md" showCloseButton={false} finalFocus={props.finalFocus}>
        <DialogHeader>
          <DialogTitle>{props.title}</DialogTitle>
          <DialogDescription>{props.detail}</DialogDescription>
        </DialogHeader>
        {error ? <DialogPanel><p className="text-sm text-destructive-foreground">{error}</p></DialogPanel> : null}
        <DialogFooter>
          <DialogClose render={<DialogAction variant="outline" />} disabled={busy}>
            Cancel
          </DialogClose>
          <Button variant="destructive" disabled={busy} onClick={() => void go()}>
            Disconnect
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

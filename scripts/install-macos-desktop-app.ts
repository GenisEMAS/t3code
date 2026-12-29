#!/usr/bin/env node

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as HostProcess from "@t3tools/shared/HostProcess";

const LAUNCH_SERVICES_REGISTER =
  "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
const MAX_BUNDLE_WALK_DEPTH = 3;

const InstallEnvConfig = Config.all({
  outputDir: Config.String("T3CODE_DESKTOP_OUTPUT_DIR").pipe(Config.option),
  installDir: Config.String("T3CODE_DESKTOP_INSTALL_DIR").pipe(Config.option),
});

class MacDesktopAppInstallError extends Schema.TaggedError<MacDesktopAppInstallError>()(
  "MacDesktopAppInstallError",
  {
    step: Schema.String,
    detail: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Could not install the desktop app while ${this.step}: ${this.detail}`;
  }
}

const RepoRoot = Effect.service(Path.Path).pipe(
  Effect.flatMap((path) => path.fromFileUrl(new URL("..", import.meta.url))),
);

const preferredParents = (arch: string): ReadonlyArray<string> => {
  if (arch === "arm64") return ["mac-arm64"];
  if (arch === "x64") return ["mac-x64", "mac"];
  return [];
};

/** Pick the bundle this Mac can launch when a release directory holds more than one. */
function chooseMacAppBundle(
  apps: ReadonlyArray<string>,
  arch: string,
  basename: (filePath: string) => string,
  dirname: (filePath: string) => string,
): string | undefined {
  if (apps.length === 1) return apps[0];

  for (const parent of preferredParents(arch)) {
    const matches = apps.filter((app) => basename(dirname(app)) === parent);
    if (matches.length === 1) return matches[0];
  }

  return undefined;
}

const collectStream = <E>(stream: Stream.Stream<Uint8Array, E>) =>
  stream.pipe(
    Stream.decodeText(),
    Stream.runFold(
      () => "",
      (acc, chunk) => acc + chunk,
    ),
  );

const runCommand = Effect.fn("runCommand")(function* (
  command: string,
  args: ReadonlyArray<string>,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const child = yield* spawner.spawn(ChildProcess.make(command, args)).pipe(
        Effect.mapError(
          (cause) =>
            new MacDesktopAppInstallError({
              step: `starting ${command}`,
              detail: cause.message,
              cause,
            }),
        ),
      );
      const [stderr, exitCode] = yield* Effect.all(
        [
          collectStream(child.stderr),
          Stream.runDrain(child.stdout),
          child.exitCode.pipe(Effect.map(Number)),
        ],
        { concurrency: "unbounded" },
      ).pipe(
        Effect.mapError(
          (cause) =>
            new MacDesktopAppInstallError({
              step: `running ${command}`,
              detail: cause.message,
              cause,
            }),
        ),
        Effect.map(([stderr, , exitCode]) => [stderr, exitCode] as const),
      );

      if (exitCode !== 0) {
        const detail = stderr.trim() || `${command} exited with ${exitCode}`;
        return yield* new MacDesktopAppInstallError({
          step: `running ${command}`,
          detail,
          cause: new Error(detail),
        });
      }
    }),
  );
});

const findAppBundles = Effect.fn("findAppBundles")(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const found: string[] = [];
  const pending: Array<{ readonly directory: string; readonly depth: number }> = [
    { directory: root, depth: 0 },
  ];

  while (pending.length > 0) {
    const next = pending.pop();
    if (!next || next.depth > MAX_BUNDLE_WALK_DEPTH) continue;
    const names = yield* fs.readDirectory(next.directory).pipe(Effect.orElseSucceed(() => []));
    for (const name of names) {
      const full = path.join(next.directory, name);
      const info = yield* fs.stat(full).pipe(Effect.orElseSucceed(() => null));
      if (info?.type !== "Directory") continue;
      // Helper apps live inside the bundle; the installable app is the outer one.
      if (name.endsWith(".app")) {
        found.push(full);
        continue;
      }
      pending.push({ directory: full, depth: next.depth + 1 });
    }
  }

  return found;
});

const installMacDesktopApp = Effect.fn("installMacDesktopApp")(function* (input: {
  readonly appPath: string | undefined;
  readonly outputDir: string | undefined;
  readonly installDir: string | undefined;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const platform = yield* HostProcess.Platform;
  if (platform !== "darwin") {
    return yield* new MacDesktopAppInstallError({
      step: "checking the host",
      detail: `This installer only copies a macOS .app, and this host is ${platform}.`,
      cause: new Error(platform),
    });
  }

  const repoRoot = yield* RepoRoot;
  const outputDir = input.outputDir ?? path.join(repoRoot, "release");
  const installDir = input.installDir ?? "/Applications";
  const arch = yield* HostProcess.Architecture;

  let appPath: string;
  if (input.appPath) {
    appPath = path.resolve(input.appPath);
  } else {
    if (!(yield* fs.exists(outputDir))) {
      return yield* new MacDesktopAppInstallError({
        step: "finding the app",
        detail: `${outputDir} does not exist. Build it with \`vp run dist:desktop:install\`.`,
        cause: new Error("missing output directory"),
      });
    }
    const apps = yield* findAppBundles(outputDir);
    const chosen = chooseMacAppBundle(apps, arch, path.basename, path.dirname);
    if (!chosen) {
      const listed = apps.length === 0 ? "(none)" : apps.join("\n");
      return yield* new MacDesktopAppInstallError({
        step: "finding the app",
        detail: `No single ${arch} app bundle under ${outputDir}.\n${listed}\nPass --app to choose one.`,
        cause: new Error("app bundle not found"),
      });
    }
    appPath = chosen;
  }

  const infoPlist = path.join(appPath, "Contents", "Info.plist");
  if (!(yield* fs.exists(infoPlist))) {
    return yield* new MacDesktopAppInstallError({
      step: "checking the app bundle",
      detail: `${appPath} is not a macOS app bundle (missing Contents/Info.plist).`,
      cause: new Error("missing Info.plist"),
    });
  }

  yield* fs.makeDirectory(installDir, { recursive: true }).pipe(
    Effect.mapError(
      (cause) =>
        new MacDesktopAppInstallError({
          step: "creating the Applications folder",
          detail: installDir,
          cause,
        }),
    ),
  );

  const destination = path.join(installDir, path.basename(appPath));
  yield* fs.remove(destination, { recursive: true, force: true }).pipe(
    Effect.mapError(
      (cause) =>
        new MacDesktopAppInstallError({
          step: "replacing the installed app",
          detail: `Could not remove ${destination}. Quit the app if it is open, then run the installer again.`,
          cause,
        }),
    ),
  );
  yield* runCommand("ditto", [appPath, destination]);
  // Spotlight and the apps window read Launch Services. A failed refresh still leaves the copy in place.
  yield* runCommand(LAUNCH_SERVICES_REGISTER, ["-f", destination]).pipe(
    Effect.catch((error) =>
      Console.log(
        `Installed ${destination}, but Launch Services did not refresh (${error.message}). Spotlight will pick it up on its own.`,
      ),
    ),
  );

  yield* Console.log(`Installed ${destination}`);
  yield* Console.log("Open it from Spotlight or the apps window.");
  return destination;
});

const command = Command.make("install-macos-desktop-app", {
  app: Flag.String("app").pipe(
    Flag.withDescription("Path to the .app bundle. Defaults to the one under release/."),
    Flag.optional,
  ),
  outputDir: Flag.String("output-dir").pipe(
    Flag.withDescription(
      "Directory to search for an .app (env: T3CODE_DESKTOP_OUTPUT_DIR). Defaults to release/.",
    ),
    Flag.optional,
  ),
  installDir: Flag.String("install-dir").pipe(
    Flag.withDescription(
      "Destination directory (env: T3CODE_DESKTOP_INSTALL_DIR). Defaults to /Applications.",
    ),
    Flag.optional,
  ),
}).pipe(
  Command.withDescription(
    "Copy a locally built T3 Code macOS app into /Applications so Spotlight and the apps window can launch it.",
  ),
  Command.withHandler((input) =>
    Effect.gen(function* () {
      const env = yield* InstallEnvConfig;
      return yield* installMacDesktopApp({
        appPath: Option.getOrUndefined(input.app),
        outputDir: Option.getOrUndefined(input.outputDir) ?? Option.getOrUndefined(env.outputDir),
        installDir:
          Option.getOrUndefined(input.installDir) ?? Option.getOrUndefined(env.installDir),
      });
    }),
  ),
);

if (import.meta.main) {
  Command.run(command, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}

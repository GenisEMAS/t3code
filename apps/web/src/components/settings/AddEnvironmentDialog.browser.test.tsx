import { Atom, AsyncResult } from "effect/reactivity";
import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import { useState } from "react";
import { EnvironmentId } from "@t3tools/contracts";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render, stubGlobal } from "../../../test/render";
import { AppAtomRegistryProvider } from "../../rpc/atomRegistry";

const mocks = vi.hoisted(() => ({
  discoveredHosts: [] as Array<{
    alias: string;
    hostname: string;
    username: null;
    port: null;
    source: "ssh-config";
  }>,
  connectSshEnvironment: vi.fn<
    (
      input: unknown,
      call?: { signal?: AbortSignal },
    ) => Promise<AtomCommandResult<EnvironmentId, Error>>
  >(async () => AsyncResult.success(EnvironmentId.make("devbox"))),
  connectPairing: vi.fn<(input: unknown) => Promise<AtomCommandResult<void, Error>>>(async () =>
    AsyncResult.success(undefined),
  ),
  refresh: () => {},
}));

vi.mock(import("../../state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: ((command: unknown) => command) as never,
}));
vi.mock(import("~/connection/onboarding"), async (original) => ({
  ...(await original()),
  connectSshEnvironment: mocks.connectSshEnvironment as never,
  connectPairing: mocks.connectPairing as never,
}));
vi.mock(import("~/state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: (() => ({
    data: mocks.discoveredHosts,
    isPending: false,
    error: null,
    refresh: mocks.refresh,
  })) as never,
}));
vi.mock(import("~/state/environments"), async (original) => ({
  ...(await original()),
  useRelayEnvironmentDiscovery: (() => ({ environments: new Map() })) as never,
}));
vi.mock(import("~/state/server"), async (original) => ({
  ...(await original()),
  primaryServerKeybindingsAtom: Atom.make([]) as never,
}));

import type { AddEnvironmentPrefill } from "~/state/linkedThreadView";
import { AddEnvironmentDialog } from "./AddEnvironmentDialog";

function Owner({
  prefill = null,
  startWithSsh = false,
}: {
  readonly prefill?: AddEnvironmentPrefill | null;
  readonly startWithSsh?: boolean;
}) {
  const [open, setOpen] = useState(prefill !== null || startWithSsh);
  const [error, setError] = useState<string | null>(null);
  return (
    <AppAtomRegistryProvider>
      <AddEnvironmentDialog
        open={open}
        startWithSsh={startWithSsh}
        prefill={prefill}
        routeTarget={null}
        error={error}
        savedEnvironments={[]}
        onOpenChange={setOpen}
        onErrorChange={setError}
      />
    </AppAtomRegistryProvider>
  );
}

function setup() {
  mocks.discoveredHosts.length = 0;
  mocks.connectSshEnvironment.mockClear();
  mocks.connectPairing.mockClear();
  return stubGlobal("desktopBridge", {
    resolveSshHost: async (alias: string) => ({
      alias,
      hostname: "devbox.internal",
      username: "config-user",
      port: 2222,
    }),
  });
}

const remoteCard = () => page.getByRole("button", { name: /Remote link/ });
const sshCard = () => page.getByRole("button", { name: /^SSH/ });

async function openDialogOnSsh() {
  await userEvent.click(page.getByRole("button", { name: "Add environment" }));
  await userEvent.click(sshCard());
  await expect.element(sshCard()).toHaveAttribute("aria-pressed", "true");
}

async function expectDefaultModeAfterReopen() {
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Add environment" }));
  await expect.element(remoteCard()).toHaveAttribute("aria-pressed", "true");
  await expect.element(sshCard()).toHaveAttribute("aria-pressed", "false");
  await expect.element(page.getByPlaceholder("backend.example.com")).toBeInTheDocument();
}

describe("AddEnvironmentDialog", () => {
  it("selects a configured alias and cancels its pending registration", async () => {
    using _bridge = setup();
    mocks.discoveredHosts.push({
      alias: "devbox",
      hostname: "devbox.internal",
      username: null,
      port: null,
      source: "ssh-config",
    });
    const pending = Promise.withResolvers<AtomCommandResult<EnvironmentId, Error>>();
    mocks.connectSshEnvironment.mockReturnValueOnce(pending.promise);
    await using _screen = await render(<Owner startWithSsh />);

    await userEvent.fill(page.getByPlaceholder("Search hosts or type devbox"), "dev");
    await userEvent.click(page.getByRole("option", { name: /devbox/ }));
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent("Connecting over SSH and preparing T3 Code…");
    expect(mocks.connectSshEnvironment.mock.calls[0]?.[0]).toMatchObject({
      target: { alias: "devbox", hostname: "devbox.internal", username: null, port: null },
    });
    const signal = mocks.connectSshEnvironment.mock.calls[0]?.[1]?.signal;
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
    expect(signal?.aborted).toBe(true);
    pending.resolve(AsyncResult.success(EnvironmentId.make("devbox")));
    await expect.element(page.getByPlaceholder("Search hosts or type devbox")).toBeEnabled();
  });

  it("pairs with a machine chosen elsewhere only if it answers as that machine", async () => {
    using _bridge = setup();
    const vm = EnvironmentId.make("vm");
    await using _screen = await render(
      <Owner prefill={{ environmentId: vm, label: "vm", host: "vm.example.ts.net" }} />,
    );

    await userEvent.fill(page.getByPlaceholder("PAIRCODE"), "PAIRCODE");
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: "Add environment" }),
    );

    await vi.waitFor(() => expect(mocks.connectPairing).toHaveBeenCalledOnce());
    expect(mocks.connectPairing.mock.calls[0]![0]).toMatchObject({ expectedEnvironmentId: vm });
  });

  it("connects over SSH to a machine chosen elsewhere only if it answers as that machine", async () => {
    using _bridge = setup();
    const vm = EnvironmentId.make("vm");
    await using _screen = await render(
      <Owner prefill={{ environmentId: vm, label: "vm", host: "vm.example.ts.net" }} />,
    );

    await userEvent.click(sshCard());
    await userEvent.fill(page.getByPlaceholder("Search hosts or type devbox"), "devbox");
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: "Add environment" }),
    );

    await vi.waitFor(() => expect(mocks.connectSshEnvironment).toHaveBeenCalledOnce());
    expect(mocks.connectSshEnvironment.mock.calls[0]![0]).toMatchObject({
      expectedEnvironmentId: vm,
    });
  });

  it("shows readiness after registering an SSH environment and resets on close", async () => {
    using _bridge = setup();
    await using _screen = await render(<Owner />);

    await openDialogOnSsh();
    await userEvent.fill(page.getByPlaceholder("Search hosts or type devbox"), "devbox");
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: "Add environment" }),
    );
    expect(mocks.connectSshEnvironment).toHaveBeenCalledOnce();

    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent("Waiting for devbox to connect…");
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).first(),
    );
    await expectDefaultModeAfterReopen();
  });
});

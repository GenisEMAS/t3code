import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import {
  isProviderAvailable,
  isProviderTextGenerationCapable,
  type EnvironmentId,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";

import { openCommandPalette } from "../../commandPaletteBus";
import { environmentCatalog } from "~/connection/catalog";
import { useEnvironmentPresentation } from "~/state/presentation";
import { environmentProjects } from "~/state/projects";
import { environmentShell } from "~/state/shell";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";

export function SshEnvironmentReadiness({
  environmentId,
  fallbackLabel,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly fallbackLabel: string;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { presentation } = useEnvironmentPresentation(environmentId);
  const projects = useAtomValue(environmentProjects.projectsAtom);
  const projectStatus = useAtomValue(environmentShell.statusAtom(environmentId));
  const providers = useAtomValue(serverEnvironment.providersValueAtom(environmentId));
  const retry = useAtomCommand(environmentCatalog.retryNow);
  const connection = presentation?.connection;
  const connected = connection?.phase === "connected";
  const issue = connection && "error" in connection ? connection.error : null;
  const label = presentation?.entry.target.label ?? fallbackLabel;
  const hasProject = projects.some(
    (project) =>
      project.environmentId === environmentId && !project.isScratch && !project.archivedAt,
  );
  const hasProvider = providers?.some(
    (provider) =>
      provider.enabled &&
      provider.installed &&
      provider.status === "ready" &&
      provider.auth.status !== "unauthenticated" &&
      isProviderAvailable(provider) &&
      isProviderTextGenerationCapable(provider) &&
      provider.models.length > 0,
  );

  return (
    <div className="space-y-4">
      <div role="status" className="space-y-2">
        <p className="text-sm font-medium">
          {connected
            ? gt`Connected to ${{ label }}`
            : issue
              ? gt`Could not connect to ${{ label }}`
              : gt`Waiting for ${{ label }} to connect…`}
        </p>
        {issue && !connected ? <p className="text-sm text-destructive">{issue}</p> : null}
        {connected ? (
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>
              {projectStatus !== "live"
                ? gt`Loading projects…`
                : hasProject
                  ? gt`Project available`
                  : gt`Open a folder or clone a repository on this machine.`}
            </li>
            <li>
              {providers === null
                ? gt`Checking providers…`
                : hasProvider
                  ? gt`Provider available`
                  : gt`Set up a provider on this machine to start a thread.`}
            </li>
          </ul>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {connected ? (
          <>
            <Button
              size="sm"
              onClick={() => {
                onClose();
                openCommandPalette({ open: "add-project", environmentId });
              }}
            >
              <T>Add project</T>
            </Button>
            {!hasProvider ? (
              <Button
                size="sm"
                variant="outline"
                render={<Link to="/settings/providers" search={{ environmentId }} />}
                onClick={onClose}
              >
                <T>Set up providers</T>
              </Button>
            ) : null}
          </>
        ) : issue ? (
          <Button size="sm" onClick={() => void retry(environmentId)}>
            <T>Retry</T>
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={onClose}>
          <T>Close</T>
        </Button>
      </div>
    </div>
  );
}

import { Download, FileCheck2, GitCommitVertical } from 'lucide-react';
import type { VersionNode } from '@/lib/documents/queries';

/**
 * The version history, read as a git log rather than as a file's revision list.
 *
 * The distinction is the point of the whole design: every node here is a
 * separate immutable object, still in the vault, still reachable by its own
 * hash. Version 3 does not replace version 1 — it descends from it, and version
 * 1 remains producible in court.
 */
export function VersionGraph({ versions }: { versions: VersionNode[] }) {
  return (
    <ol className="flex flex-col">
      {versions.map((version, index) => {
        const isLatest = index === 0;
        const isLast = index === versions.length - 1;

        return (
          <li key={version.id} className="relative flex gap-3 pb-5 last:pb-0">
            {!isLast ? (
              <span
                className="absolute left-[11px] top-6 h-full w-px bg-border"
                aria-hidden
              />
            ) : null}

            <span className="relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface">
              {version.isOriginal ? (
                <FileCheck2 className="h-3.5 w-3.5 text-verified" aria-hidden />
              ) : (
                <GitCommitVertical className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-sm font-medium">Version {version.versionNo}</span>
                {version.isOriginal ? (
                  <span className="text-xs text-verified">original</span>
                ) : null}
                {isLatest ? <span className="text-xs text-muted-foreground">current</span> : null}
                <span className="text-xs text-muted-foreground">
                  {version.createdByName} ·{' '}
                  {version.createdAt.toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              {version.changeReason ? (
                <p className="mt-1 text-sm">{version.changeReason}</p>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  Original filing — no prior version.
                </p>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <code className="hash text-[11px] text-muted-foreground">{version.sha256}</code>
                <span className="text-[11px] text-muted-foreground">
                  {formatBytes(version.sizeBytes)} · {version.mimeType}
                </span>
                <a
                  href={`/api/documents/${version.id}/content`}
                  className="inline-flex items-center gap-1 text-[11px] text-primary underline-offset-2 hover:underline"
                >
                  <Download className="h-3 w-3" aria-hidden />
                  Download this version
                </a>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

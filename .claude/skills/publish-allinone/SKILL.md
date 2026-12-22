---
name: publish-allinone
description: Use in this repository when asked to export the all-in-one image, deploy it locally, or commit or push release changes. Choose only the operations explicitly requested.
---

# All-in-one release

Treat export, staging and commit, push, and deployment as separate permissions. An export alone ends with a verified archive. For an ambiguous release request, clarify the target and actions before changing Git state or running services.

## Shared safeguards

- Work from this repository's root in PowerShell on Windows. Check the branch, working tree, index and relevant changes. Preserve unrelated edits and existing staged content. Verify the source and destination before acting; redact credentials.
- Keep `.env`, `data/`, `backups/`, `models/`, `dist/`, `deliverables/`, `*.tar`, `.claude/settings.local.json` and `.claude/worktrees/` local. Protect secrets, databases, uploaded videos and weights in both Git and the image build context. Check exclusions before building.
- Match checks to the requested release and affected areas. For a full release, use `pytest tests` in `backend` and `npm run build` in `frontend` as applicable. If required checks fail, resolve in-scope issues or report the blocker. Do not publish a failing release without explicit approval.

## Select only requested actions

**Commit:** Review the exact paths and staged diff. Stage only approved changes, including skill changes only when in scope. Do not include unrelated staged changes. If there is nothing to commit, report that result.

**Push:** Verify the intended remote, branch and outgoing commits. Push only the authorized revision to the agreed branch. No implicit commit, force push or deployment.

**Export:** Check for conflicting image tags and output files before replacing anything. Use the repository's [export script](../../../scripts/export-allinone-image.ps1) with the release paths below. Check the reported versioned tar and `dist\skating-analyzer-allinone-latest.tar` are present and nonempty.

```powershell
.\scripts\export-allinone-image.ps1 -ImageName skating-analyzer-allinone -ImageTag latest -OutputDir .\dist
```

**Local deployment:** Verify the intended `skating-analyzer-allinone:latest` image belongs to this checkout. Check container `skating-allinone`, port `8080:80` and the data paths. Get explicit approval before stopping, removing or replacing an existing container. Avoid concurrent writers to the same data. Use an agreed alternate port if needed.

Preserve mounts `${PWD}\data:/data`, `${PWD}\backups:/backups`, `${PWD}\models:/models:ro` and, if present, `${PWD}\.env:/workspace/.env:ro`. If `.env` is absent, omit that mount; provider calls may need credentials supplied through the deployment environment. Verify container status and `curl.exe -f http://localhost:8080/api/health` on the actual port.

Report the requested results only: relevant checks and gaps, branch and commit or push status, archive paths and image tag, or container, health result and actual local URL.

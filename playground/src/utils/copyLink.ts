import { fileService } from "../services/fileService";

export async function copyLink(id?: string, scope: "page" | "workspace" = "page") {
  const workspace = !id || scope === "workspace";
  const url = workspace
    ? fileService.shareWorkspaceUrl(id)
    : await fileService.shareDocumentUrl(id);
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    window.prompt(`Copy ${workspace ? "workspace" : "page"} link`, url);
    return false;
  }
}

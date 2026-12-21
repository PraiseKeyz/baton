import * as fs from "node:fs";
import { randomUUID } from "node:crypto";
import * as v from "vscode";

export const MEDIA_FOLDER = "media";
export const VENDOR_FOLDER = "vendor";

export function renderHtml(webview: v.Webview, extensionUri: v.Uri): string {
  const nonce = randomUUID().replaceAll("-", "");
  const asset = (...parts: string[]) => webview.asWebviewUri(v.Uri.joinPath(extensionUri, ...parts)).toString();
  const template = fs.readFileSync(v.Uri.joinPath(extensionUri, MEDIA_FOLDER, "chat.html").fsPath, "utf8");
  const values: Record<string, string> = {
    csp: [
      "default-src 'none'",
      `style-src ${webview.cspSource}`,
      `font-src ${webview.cspSource}`,
      `img-src ${webview.cspSource} data:`,
      `script-src 'nonce-${nonce}'`,
    ].join("; "),
    nonce,
    css: asset(MEDIA_FOLDER, "chat.css"),
    js: asset(MEDIA_FOLDER, "chat.js"),
    markdown: asset(VENDOR_FOLDER, "markdown.js"),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match);
}

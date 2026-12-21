import type * as v from "vscode";

export interface ChatSurface {
  readonly kind: "tab" | "sidebar";
  readonly webview: v.Webview;
  readonly column: v.ViewColumn | undefined;
  readonly active: boolean;
  reveal(): void;
  setTitle(title: string): void;
  onDidDispose(listener: () => void): v.Disposable;
}

export function tabSurface(panel: v.WebviewPanel): ChatSurface {
  return {
    kind: "tab",
    webview: panel.webview,
    get column() {
      return panel.viewColumn;
    },
    get active() {
      return panel.active;
    },
    reveal: () => panel.reveal(),
    setTitle: (title) => {
      panel.title = title;
    },
    onDidDispose: (listener) => panel.onDidDispose(listener),
  };
}

export function sidebarSurface(view: v.WebviewView): ChatSurface {
  return {
    kind: "sidebar",
    webview: view.webview,
    column: undefined,
    get active() {
      return view.visible;
    },
    reveal: () => view.show(false),
    setTitle: (title) => {
      view.description = title;
    },
    onDidDispose: (listener) => view.onDidDispose(listener),
  };
}

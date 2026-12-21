interface MarkdownIt {
  render(source: string): string;
  disable(rules: string[]): MarkdownIt;
}

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

interface Window {
  markdownit?: (options: { html: boolean; linkify: boolean; breaks: boolean }) => MarkdownIt;
}

declare function acquireVsCodeApi(): VsCodeApi;

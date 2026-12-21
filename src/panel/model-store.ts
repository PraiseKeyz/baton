import type * as v from "vscode";
import { STATE_KEYS } from "../config";
import type { ModelSelection } from "./protocol";

export class ModelStore {
  constructor(private readonly state: v.Memento) {}

  last(): ModelSelection | undefined {
    return this.state.get<ModelSelection>(STATE_KEYS.lastModel);
  }

  remember({ model, effort }: ModelSelection): Thenable<void> {
    return this.state.update(STATE_KEYS.lastModel, { model, effort });
  }
}

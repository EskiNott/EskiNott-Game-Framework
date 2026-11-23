export type JsonValue =
  | null | boolean | number | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** A game owns its inputs, state and the resources associated with this run. */
export interface GameSession<State extends JsonValue = JsonValue> {
  dispatch(input: unknown): void | Promise<void>;
  snapshot(): State;
  close(): void | Promise<void>;
  step?(): void | Promise<void>;
  save?(): void | Promise<void>;
  load?(): boolean | Promise<boolean>;
}

export type OpenGame<State extends JsonValue = JsonValue> =
  (start: unknown) => GameSession<State> | Promise<GameSession<State>>;

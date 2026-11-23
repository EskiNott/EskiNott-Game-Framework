export type JsonValue =
  | null | boolean | number | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

type JsonShape<State> =
  State extends JsonValue ? State :
  State extends (...args: never[]) => unknown ? never :
  State extends object ? { [Key in keyof State]: Key extends string | number ? JsonShape<State[Key]> : never } :
  never;

/** A game owns its inputs, state and the resources associated with this run. */
export interface GameSession<State = JsonValue> {
  dispatch(input: unknown): void | Promise<void>;
  snapshot(): State & (JsonValue | JsonShape<State>);
  close(): void | Promise<void>;
  step?(): void | Promise<void>;
  save?(): void | Promise<void>;
  load?(): boolean | Promise<boolean>;
}

export type OpenGame<State = JsonValue> =
  (start: unknown) => GameSession<State> | Promise<GameSession<State>>;

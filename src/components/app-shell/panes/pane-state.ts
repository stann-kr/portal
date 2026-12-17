import type {
  NoteReferenceCursor,
  NoteReferencePage,
  NoteReferenceSnapshot,
  NoteReferenceSource,
} from "@/lib/actions/noteReferences";

export type PaneBinding = {
  owner: string;
  scopeKey: string;
  source: NoteReferenceSource;
};

export type PaneRequest =
  | { kind: "list"; cursor: NoteReferenceCursor | null }
  | { kind: "read"; noteId: string };

export type PaneResult =
  | { kind: "list"; page: NoteReferencePage }
  | { kind: "read"; snapshot: NoteReferenceSnapshot }
  | { kind: "denied" | "duplicate" | "error" };

type OpenReference = {
  binding: PaneBinding;
  sequence: number;
  requestSource: NoteReferenceSource;
  request: PaneRequest;
  result: PaneResult | null;
  page: NoteReferencePage | null;
};

export type PaneState = {
  reference: OpenReference | null;
  selected: "primary" | "reference";
  notice: string | null;
};

export const INITIAL_PANE_STATE: PaneState = { reference: null, selected: "primary", notice: null };

type PaneEvent =
  | { type: "open"; binding: PaneBinding; sequence: number }
  | { type: "source"; binding: PaneBinding }
  | { type: "unmount"; owner: string }
  | { type: "select"; selected: PaneState["selected"] }
  | { type: "request"; request: PaneRequest; sequence: number }
  | { type: "settle"; sequence: number; result: PaneResult }
  | { type: "close" };

const SCOPE_CHANGED = "노트의 저장 위치가 바뀌어 지난 노트를 닫았습니다.";
const SAME_NOTE = "지금 편집 중인 노트입니다.";

function isPrimary(source: NoteReferenceSource, request: PaneRequest) {
  return source.kind === "note" && request.kind === "read" && source.noteId === request.noteId;
}

export function paneReducer(state: PaneState, event: PaneEvent): PaneState {
  const { reference } = state;
  switch (event.type) {
    case "open":
      if (reference?.binding.owner === event.binding.owner && reference.binding.scopeKey === event.binding.scopeKey) {
        return { ...state, selected: "reference" };
      }
      return {
        notice: null,
        selected: "reference",
        reference: { binding: event.binding, sequence: event.sequence, requestSource: event.binding.source, request: { kind: "list", cursor: null }, result: null, page: null },
      };
    case "source":
      if (!reference || reference.binding.owner !== event.binding.owner) return state;
      if (reference.binding.scopeKey !== event.binding.scopeKey) return { ...INITIAL_PANE_STATE, notice: SCOPE_CHANGED };
      if (isPrimary(event.binding.source, reference.request)) return { ...INITIAL_PANE_STATE, notice: SAME_NOTE };
      return { ...state, reference: { ...reference, binding: event.binding } };
    case "unmount":
      return reference?.binding.owner === event.owner ? INITIAL_PANE_STATE : state;
    case "close":
      return INITIAL_PANE_STATE;
    case "select":
      return reference && state.selected !== event.selected ? { ...state, selected: event.selected } : state;
    case "request":
      if (!reference) return state;
      if (isPrimary(reference.binding.source, event.request)) return { ...state, notice: SAME_NOTE };
      return {
        ...state,
        notice: null,
        reference: {
          ...reference,
          request: event.request,
          sequence: event.sequence,
          requestSource: reference.binding.source,
          result: null,
          page: event.request.kind === "list" && event.request.cursor ? reference.page : null,
        },
      };
    case "settle": {
      if (!reference || event.sequence !== reference.sequence || reference.result) return state;
      let page = event.result.kind === "denied" ? null : reference.page;
      if (event.result.kind === "list") {
        const result = event.result.page;
        page = { ...result, rows: [...(page?.rows ?? []), ...result.rows] };
      }
      return { ...state, reference: { ...reference, result: event.result, page } };
    }
  }
}

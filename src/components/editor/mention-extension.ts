/**
 * 커뮤니티 멘션 node(캔버스 Mentions1213 ②). 한 덩어리(atom) 글자라 Backspace 한 번에 지워지고 가운데가 깨지지 않는다.
 * 저장 HTML은 `<span data-mention-id="<계정 id>">@이름</span>`(src/lib/mentions.ts mentionSpanHtml과 같은 모양)이다.
 * schema에는 모든 편집기가 같이 둔다(공동 편집 시드·서버 복원이 같은 schema를 쓴다). @ 후보 목록은 커뮤니티 글
 * 편집기에만 뜬다(EditorMentionMenu).
 */
import { Node, mergeAttributes } from "@tiptap/core";
import { MENTION_ID_PATTERN } from "@/lib/mentions";

export const MENTION_NODE_NAME = "mention";

export const MentionNode = Node.create({
  name: MENTION_NODE_NAME,
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  draggable: false,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const value = element.getAttribute("data-mention-id");
          return value && MENTION_ID_PATTERN.test(value) ? value : null;
        },
        renderHTML: (attributes: Record<string, unknown>) =>
          typeof attributes.id === "string" ? { "data-mention-id": attributes.id } : {},
      },
      label: {
        default: "",
        parseHTML: (element: HTMLElement) => (element.textContent ?? "").replace(/^@/u, ""),
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    // 다른 span 규칙(글자 모양 mark)보다 먼저 맞춘다.
    return [{ tag: "span[data-mention-id]", priority: 60 }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), `@${String(node.attrs.label ?? "")}`];
  },

  renderText({ node }) {
    return `@${String(node.attrs.label ?? "")}`;
  },

  addKeyboardShortcuts() {
    return {
      // 커서 바로 앞이 멘션이면 멘션을 통째로 지운다(브라우저마다 contenteditable=false 지우기가 달라 직접 맡는다).
      Backspace: () => {
        const { selection } = this.editor.state;
        if (!selection.empty) return false;
        const before = selection.$from.nodeBefore;
        if (!before || before.type.name !== MENTION_NODE_NAME) return false;
        return this.editor.commands.command(({ tr }) => {
          tr.delete(selection.from - before.nodeSize, selection.from);
          return true;
        });
      },
    };
  },
});

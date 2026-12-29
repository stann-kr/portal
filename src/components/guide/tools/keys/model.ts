export type CamelotNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type CamelotLetter = "A" | "B";
export type CamelotKey = `${CamelotNumber}${CamelotLetter}`;

export type KeyRelationKind = "same" | "minus1" | "plus1" | "relative" | "boost" | "other";

export const CAMELOT_NUMBERS: readonly CamelotNumber[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const ALL_CAMELOT_KEYS: readonly CamelotKey[] = CAMELOT_NUMBERS.flatMap(
  (num) => [`${num}A`, `${num}B`] as const,
);

export function wrapCamelotNumber(value: number): CamelotNumber {
  const normalized = (((value - 1) % 12) + 12) % 12;
  return (normalized + 1) as CamelotNumber;
}

export function parseCamelotKey(key: CamelotKey): { number: CamelotNumber; letter: CamelotLetter } {
  const letter = key.endsWith("A") ? "A" : "B";
  const number = Number(key.slice(0, -1)) as CamelotNumber;
  return { number, letter };
}

export function formatCamelotKey(number: CamelotNumber, letter: CamelotLetter): CamelotKey {
  return `${number}${letter}`;
}

export type CamelotRelationEntry = {
  key: CamelotKey;
  kind: Exclude<KeyRelationKind, "other">;
  label: string;
  description: string;
  experimental: boolean;
};

export function getCamelotRelations(base: CamelotKey): readonly CamelotRelationEntry[] {
  const { number, letter } = parseCamelotKey(base);
  const opposite: CamelotLetter = letter === "A" ? "B" : "A";
  const prev = formatCamelotKey(wrapCamelotNumber(number - 1), letter);
  const next = formatCamelotKey(wrapCamelotNumber(number + 1), letter);
  const rel = formatCamelotKey(number, opposite);
  const boost = formatCamelotKey(wrapCamelotNumber(number + 2), letter);

  return [
    {
      key: base,
      kind: "same",
      label: "같은 키",
      description: `${base}에서 ${base}로 이어집니다. 가장 안전하게 겹칠 수 있습니다.`,
      experimental: false,
    },
    {
      key: prev,
      kind: "minus1",
      label: "숫자 −1",
      description: `${base}에서 ${prev}로 한 칸 내려갑니다. 같은 ${letter === "A" ? "단조" : "장조"} 안에서 자연스럽게 이어집니다.`,
      experimental: false,
    },
    {
      key: next,
      kind: "plus1",
      label: "숫자 +1",
      description: `${base}에서 ${next}로 한 칸 올라갑니다.${number === 12 ? " 12 다음은 1로 이어집니다." : " 같은 조 안에서 자연스럽게 이어집니다."}`,
      experimental: false,
    },
    {
      key: rel,
      kind: "relative",
      label: "A↔B 전환",
      description: `${base}에서 ${rel}로 같은 숫자에서 알파벳만 바꿉니다. 분위기가 ${letter === "A" ? "단조에서 장조로" : "장조에서 단조로"} 바뀝니다.`,
      experimental: false,
    },
    {
      key: boost,
      kind: "boost",
      label: "+2 (실험용)",
      description: `${base}에서 ${boost}로 두 칸 이동합니다. 변화를 노리는 실험이므로 짧게 겹쳐 보고 거칠면 원래 후보로 돌아옵니다.`,
      experimental: true,
    },
  ];
}

export function classifyKeyPair(base: CamelotKey, target: CamelotKey): KeyRelationKind {
  if (base === target) return "same";
  const a = parseCamelotKey(base);
  const b = parseCamelotKey(target);
  if (a.number === b.number && a.letter !== b.letter) return "relative";
  if (a.letter === b.letter) {
    if (wrapCamelotNumber(a.number - 1) === b.number) return "minus1";
    if (wrapCamelotNumber(a.number + 1) === b.number) return "plus1";
    if (wrapCamelotNumber(a.number + 2) === b.number) return "boost";
  }
  return "other";
}

export function isStandardMatch(base: CamelotKey, target: CamelotKey): boolean {
  const kind = classifyKeyPair(base, target);
  return kind === "same" || kind === "minus1" || kind === "plus1" || kind === "relative";
}

export function describePairRelation(base: CamelotKey, target: CamelotKey): string {
  const relations = getCamelotRelations(base);
  const found = relations.find((entry) => entry.key === target);
  if (found) return found.description;
  return `${base}와 ${target}는 인접한 카멜롯 후보가 아닙니다. 겹칠 부분을 헤드폰으로 먼저 들어 보고 판단합니다.`;
}

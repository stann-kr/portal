import { ChoiceGroup } from "@/components/ui/choice-group";
import type { CommunityAudience } from "@/lib/community-audience";

const options = [
  { value: "ALL", label: "모두" },
  { value: "ENROLLED", label: "수강생만" },
] as const;

export function AudienceChoice({ value, onChange, disabled }: {
  value: CommunityAudience;
  onChange: (value: CommunityAudience) => void;
  disabled?: boolean;
}) {
  return <ChoiceGroup label="받는 사람" variant="segment" options={options} value={value} onChange={onChange} disabled={disabled} />;
}

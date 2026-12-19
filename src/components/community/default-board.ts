import { resolveCommunityBoardType, type CommunityBoardType } from "@/lib/community-location";

/**
 * 주소에 게시판이 없을 때 처음 여는 게시판. 기본은 자유 게시판이지만 채널이 하나도 없으면 자유 게시판은
 * 글을 쓸 수 없는 막다른 화면이라 믹스셋을 연다. 주소에 게시판을 적었으면 그대로 연다. 서버 page와 client 복원이 함께 쓴다.
 */
export function defaultCommunityBoardType(requested: string | null | undefined, channelCount: number): CommunityBoardType {
  if (!requested && channelCount === 0) return "FEEDBACK";
  return resolveCommunityBoardType(requested);
}

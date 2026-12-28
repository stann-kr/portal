import type { NextConfig } from "next";

/**
 * @file next.config.ts
 * @description Next.js 설정 파일.
 * OpenNext(@opennextjs/cloudflare)로 전환하여 로컬 개발 환경에서도
 * Cloudflare D1 바인딩은 wrangler dev가 자동으로 처리합니다.
 *
 * 참고: @cloudflare/next-on-pages는 제거되었으므로 setupDevPlatform() 호출 불필요.
 * 로컬 D1 접근은 `.wrangler/state/v3/d1`의 SQLite 파일을 통해 이루어집니다.
 */

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "bcryptjs"],
  // 미리 받은 화면(IntentPrefetch)을 다시 쓰는 시간. 기본 5분이면 그사이 바뀐 글·과제가 옛 내용으로 열린다.
  // Next가 받는 최솟값이 30초다. 저장·새로고침은 이 시간과 관계없이 캐시를 비운다.
  experimental: { staleTimes: { static: 30 } },
};

export default nextConfig;

// Next가 처리하는 CSS module을 Node 시험에서는 class 이름만 돌려주는 객체로 읽는다.
require.extensions[".css"] = (module) => {
  module.exports = new Proxy({}, {
    get: (_, key) => (key === "__esModule" || typeof key !== "string" ? undefined : key),
  });
};

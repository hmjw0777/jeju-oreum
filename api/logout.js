// 서명 토큰은 서버에 저장하지 않으므로, 로그아웃은 화면이 토큰을 버리는 것으로 끝난다. (7일 뒤 자동 만료)
module.exports = function (req, res) { res.status(200).json({ ok: true }); };

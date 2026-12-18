const L = require('./_lib');
module.exports = L.wrap(async function (req, res) { res.status(200).json({ username: L.verify(req) }); });   // 게스트면 null

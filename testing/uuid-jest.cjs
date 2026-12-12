const { randomUUID } = require('node:crypto');

function v4() {
  return randomUUID();
}

module.exports = { v4 };

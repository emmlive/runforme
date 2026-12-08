const jwt = require("jsonwebtoken");

function createSocketJwtVerifier(secret) {
  if (typeof secret !== "string" || !secret.trim()) {
    throw new Error("Socket JWT secret is required");
  }

  return function verifySocketToken(token) {
    if (typeof token !== "string" || !token.trim()) {
      throw new Error("Invalid credential");
    }

    return jwt.verify(token, secret, {
      algorithms: ["HS256"],
    });
  };
}

module.exports = { createSocketJwtVerifier };

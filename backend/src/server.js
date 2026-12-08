require("dotenv").config();

// ============================
// ENVIRONMENT VALIDATION
// ============================
const REQUIRED_ENV_VARS = [
  "DATABASE_URL",
  "JWT_SECRET",
  "FRONTEND_URL",
];

if (process.env.NODE_ENV === "production") {
  for (const key of REQUIRED_ENV_VARS) {
    if (!process.env[key]) {
      console.error(`❌ Missing required environment variable: ${key}`);
      process.exit(1);
    }
  }
}

const http = require("http");
const { Server } = require("socket.io");
const app = require("./app");
const prisma = require("./config/db");
const {
  createSocketAuthorization,
} = require("./services/socketAuthorization");
const {
  installSocketSecurityGateway,
  installSocketSessionMonitor,
} = require("./services/socketSecurityGateway");
const {
  createSocketJwtVerifier,
} = require("./services/socketJwtVerifier");
const { corsOrigin } = require("./config/cors");

const PORT = Number(process.env.PORT) || 5050;

// ============================
// CREATE HTTP SERVER
// ============================
const server = http.createServer(app);

// ============================
// SOCKET.IO CONFIG
// ============================
const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
    credentials: true,
  },
});

const socketAuthorization = createSocketAuthorization({
  verifyToken: createSocketJwtVerifier(process.env.JWT_SECRET),
  prisma,
});

installSocketSecurityGateway(io, socketAuthorization);
installSocketSessionMonitor(io, socketAuthorization);


// Make io available inside routes
const {
  createSocketEventAuthorization,
} = require("./services/socketEventAuthorization");

const {
  createSecureSocketDelivery,
  createSecureSocketEmitter,
} = require("./services/secureSocketDelivery");

const socketEventAuthorization =
  createSocketEventAuthorization({ prisma });

const secureSocketDelivery =
  createSecureSocketDelivery({
    io,
    authorization: socketAuthorization,
    eventAuthorization: socketEventAuthorization,
  });

app.set(
  "io",
  createSecureSocketEmitter(secureSocketDelivery)
);

// ============================
// START SERVER
// ============================
server.listen(PORT, () => {
  console.log("===================================");
  console.log(`🚀 SERVER LIVE [${process.env.NODE_ENV || "development"}]`);
  console.log(`📡 URL: http://localhost:${PORT}`);
  console.log("===================================");
});

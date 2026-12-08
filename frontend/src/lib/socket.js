import { io } from "socket.io-client";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5050";

export const socket = io(API_URL, {
    transports: ["websocket"],
    autoConnect: false,
    auth: (callback) => {
        let token = null;

        try {
            token = window.localStorage.getItem("token");
        } catch {
            // Storage unavailable: server authentication fails closed.
        }

        callback({ token });
    },
});

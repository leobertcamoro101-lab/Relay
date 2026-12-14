import { useCallback, useEffect, useState } from "react";
import { useHttpClient } from "./useHttpClient";
import { parseRoomName } from "../utils/roomName";
import type { CustomRoom } from "../types";

// Owns the user-created rooms: the list, creating one and deleting one. The
// three built-in rooms are fixed and live in the Sidebar. Like useConversations.
// The list is fetched on mount and again whenever the tab regains focus, which
// is how rooms other people made show up.
export const useRooms = (
  token: string | null,
  currentRoom: string,
  switchRoom: (room: string) => void,
  fallbackRoom: string
) => {
  const [rooms, setRooms] = useState<CustomRoom[]>([]);
  const [loaded, setLoaded] = useState(false);
  const { sendRequest } = useHttpClient();

  const refreshRooms = useCallback(async () => {
    if (!token) return;
    try {
      const data = await sendRequest(`${import.meta.env.VITE_BACKEND_URL}/rooms`, "GET", null, {
        Authorization: `Bearer ${token}`,
      });
      setRooms(data.rooms ?? []);
      setLoaded(true);
    } catch {
      // error already captured by useHttpClient's error state
    }
  }, [token, sendRequest]);

  useEffect(() => {
    void refreshRooms();
  }, [refreshRooms]);

  useEffect(() => {
    const onBack = () => {
      if (!document.hidden) void refreshRooms();
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    return () => {
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
    };
  }, [refreshRooms]);

  // Resolves to null on success, or a message to show in the dialog.
  const createRoom = useCallback(
    async (name: string): Promise<string | null> => {
      if (!token) return "You are signed out.";
      const parsed = parseRoomName(name);
      if ("error" in parsed) return parsed.error;
      if (rooms.some((r) => r.id === parsed.id)) return "A room with that name already exists.";
      try {
        const data = await sendRequest(
          `${import.meta.env.VITE_BACKEND_URL}/rooms`,
          "POST",
          JSON.stringify({ name }),
          { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
        );
        const created: CustomRoom = data.room ?? { id: parsed.id, mine: true };
        setRooms((prev) => (prev.some((r) => r.id === created.id) ? prev : [...prev, created]));
        switchRoom(created.id);
        return null;
      } catch (err) {
        return err instanceof Error && err.message ? err.message : "Could not create the room.";
      }
    },
    [token, rooms, sendRequest, switchRoom]
  );

  const deleteRoom = useCallback(
    async (id: string) => {
      if (!token) return;
      try {
        await sendRequest(`${import.meta.env.VITE_BACKEND_URL}/rooms/${id}`, "DELETE", null, {
          Authorization: `Bearer ${token}`,
        });
        setRooms((prev) => prev.filter((r) => r.id !== id));
        if (id === currentRoom) switchRoom(fallbackRoom);
      } catch {
        // error already captured by useHttpClient's error state
      }
    },
    [token, sendRequest, currentRoom, switchRoom, fallbackRoom]
  );

  return { rooms, loaded, createRoom, deleteRoom, refreshRooms };
};

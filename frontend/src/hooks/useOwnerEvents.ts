import { useEffect, useRef, useState } from "react";
import type { ActivityEvent } from "../types/distributions";

export type SSEConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline";

export function useOwnerEvents(
  enabled: boolean,
  onEvent: (event: ActivityEvent) => void,
): SSEConnectionStatus {
  const [status, setStatus] = useState<SSEConnectionStatus>(() =>
    enabled && typeof EventSource !== "undefined" ? "connecting" : "offline",
  );
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") {
      setStatus("offline");
      return;
    }

    setStatus("connecting");
    const es = new EventSource("/api/v1/events/stream", {
      withCredentials: true,
    });

    const handleConnected = () => {
      setStatus("connected");
    };

    const handleAccessEvent = (raw: Event) => {
      const msg = raw as MessageEvent<string>;
      if (!msg.data) return;
      try {
        const parsed = JSON.parse(msg.data) as ActivityEvent;
        onEventRef.current(parsed);
      } catch {
        // Ignore malformed payloads
      }
    };

    es.onopen = () => {
      setStatus("connected");
    };

    es.onerror = () => {
      setStatus("reconnecting");
    };

    es.addEventListener("connected", handleConnected);
    es.addEventListener("access_event", handleAccessEvent);

    return () => {
      es.removeEventListener("connected", handleConnected);
      es.removeEventListener("access_event", handleAccessEvent);
      es.close();
    };
  }, [enabled]);

  return status;
}


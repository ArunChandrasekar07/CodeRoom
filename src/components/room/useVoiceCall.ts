"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Awareness } from "y-protocols/awareness";

// Peer-to-peer audio (WebRTC). Signalling rides on the room's existing awareness channel, so no extra server is needed.
// Offers and answers carry their ICE candidates (we wait for gathering), which keeps it to one message each way.
// Without a TURN relay a few strict networks cannot connect; a public STUN server covers most home and office networks.

interface Signal {
  n: number;
  to: number;
  kind: "offer" | "answer";
  sdp: string;
}

const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] };

function gathered(pc: RTCPeerConnection, ms = 3000): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    }
    function check() {
      if (pc.iceGatheringState === "complete") done();
    }
    pc.addEventListener("icegatheringstatechange", check);
  });
}

export function useVoiceCall(awareness: Awareness | null, myId: number) {
  const [inCall, setInCall] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [peers, setPeers] = useState<{ id: number; stream: MediaStream }[]>([]);
  // Other people who are in the voice call right now, so someone who has not joined can be told and offered a Join button.
  const [callers, setCallers] = useState<{ id: number; name: string; role?: string }[]>([]);
  const local = useRef<MediaStream | null>(null);
  const pcs = useRef(new Map<number, RTCPeerConnection>());
  const outbox = useRef<Signal[]>([]);
  const seen = useRef(new Map<number, number>());
  const last = useRef(0);
  const active = useRef(false);

  const publishPeers = () =>
    setPeers(
      [...pcs.current.entries()]
        .map(([id, pc]) => ({ id, stream: (pc as RTCPeerConnection & { _stream?: MediaStream })._stream }))
        .filter((p): p is { id: number; stream: MediaStream } => !!p.stream)
    );

  const send = useCallback(
    (to: number, kind: Signal["kind"], sdp: string) => {
      if (!awareness) return;
      last.current = Math.max(Date.now(), last.current + 1);
      outbox.current = [...outbox.current, { n: last.current, to, kind, sdp }].slice(-4);
      awareness.setLocalStateField("rtc", outbox.current);
    },
    [awareness]
  );

  const closePeer = useCallback((id: number) => {
    const pc = pcs.current.get(id);
    if (pc) {
      pc.onconnectionstatechange = null;
      pc.ontrack = null;
      pc.close();
      pcs.current.delete(id);
      publishPeers();
    }
  }, []);

  const makePc = useCallback(
    (id: number) => {
      closePeer(id);
      const pc = new RTCPeerConnection(ICE) as RTCPeerConnection & { _stream?: MediaStream };
      local.current?.getTracks().forEach((t) => pc.addTrack(t, local.current!));
      pc.ontrack = (ev) => {
        pc._stream = ev.streams[0] ?? new MediaStream([ev.track]);
        publishPeers();
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") {
          setError("Could not connect the audio. Your network may block peer-to-peer calls.");
          closePeer(id);
        }
      };
      pcs.current.set(id, pc);
      return pc;
    },
    [closePeer]
  );

  // React to everyone else's state: start calls with newcomers, answer offers, drop people who left.
  useEffect(() => {
    if (!awareness || !inCall) return;
    const onChange = async () => {
      if (!active.current) return;
      const states = awareness.getStates();
      for (const [id, st] of states) {
        if (id === myId) continue;
        const inThere = !!(st as { call?: boolean }).call;
        if (!inThere) {
          if (pcs.current.has(id)) closePeer(id);
          continue;
        }
        // Handle signals addressed to me.
        const sigs = ((st as { rtc?: Signal[] }).rtc ?? []).filter((s) => s.to === myId && s.n > (seen.current.get(id) ?? 0)).sort((a, b) => a.n - b.n);
        for (const s of sigs) {
          seen.current.set(id, s.n);
          try {
            if (s.kind === "offer") {
              const pc = makePc(id);
              await pc.setRemoteDescription({ type: "offer", sdp: s.sdp });
              await pc.setLocalDescription(await pc.createAnswer());
              await gathered(pc);
              send(id, "answer", pc.localDescription!.sdp);
            } else {
              const pc = pcs.current.get(id);
              if (pc && pc.signalingState === "have-local-offer") await pc.setRemoteDescription({ type: "answer", sdp: s.sdp });
            }
          } catch {
            setError("Audio negotiation failed. Try leaving and joining the call again.");
            closePeer(id);
          }
        }
        // The lower id makes the offer, so two people joining at once never both offer.
        if (!pcs.current.has(id) && myId < id) {
          try {
            const pc = makePc(id);
            await pc.setLocalDescription(await pc.createOffer());
            await gathered(pc);
            send(id, "offer", pc.localDescription!.sdp);
          } catch {
            setError("Audio negotiation failed. Try leaving and joining the call again.");
            closePeer(id);
          }
        }
      }
      for (const id of [...pcs.current.keys()]) if (!states.has(id)) closePeer(id);
    };
    awareness.on("change", onChange);
    onChange();
    return () => awareness.off("change", onChange);
  }, [awareness, inCall, myId, makePc, closePeer, send]);

  const leave = useCallback(() => {
    active.current = false;
    for (const id of [...pcs.current.keys()]) closePeer(id);
    local.current?.getTracks().forEach((t) => t.stop());
    local.current = null;
    outbox.current = [];
    seen.current.clear();
    awareness?.setLocalStateField("call", false);
    awareness?.setLocalStateField("rtc", null);
    setInCall(false);
    setMuted(false);
    setPeers([]);
  }, [awareness, closePeer]);

  const join = useCallback(async () => {
    if (!awareness || active.current) return;
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      setError("This browser does not support voice calls.");
      return;
    }
    try {
      local.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      setError("Microphone access was blocked. Allow it in the address bar and try again.");
      return;
    }
    active.current = true;
    setInCall(true);
    awareness.setLocalStateField("call", true);
  }, [awareness]);

  const toggleMute = useCallback(() => {
    const next = !muted;
    local.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
  }, [muted]);

  useEffect(() => {
    if (!awareness) return;
    const scan = () => {
      const out: { id: number; name: string; role?: string }[] = [];
      awareness.getStates().forEach((st, id) => {
        if (id === myId) return;
        const state = st as { call?: boolean; user?: { name?: string; role?: string } };
        if (state.call === true) out.push({ id, name: state.user?.name || "Someone", role: state.user?.role });
      });
      setCallers((prev) => (prev.length === out.length && prev.every((p, i) => p.id === out[i].id) ? prev : out));
    };
    scan();
    awareness.on("change", scan);
    return () => awareness.off("change", scan);
  }, [awareness, myId]);

  useEffect(() => () => leave(), [leave]);

  return { inCall, muted, error, peers, callers, join, leave, toggleMute, dismissError: () => setError(null) };
}

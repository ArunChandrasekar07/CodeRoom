const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no ambiguous chars (i, l, o, 0, 1)

/** Generates a short, URL-safe room id like `k7x-m2q-p9d`. Uses crypto for unpredictability. */
export function generateRoomId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return [chars.slice(0, 3), chars.slice(3, 6), chars.slice(6, 9)].map((g) => g.join("")).join("-");
}

const ROOM_ID_RE = /^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/;

export function isValidRoomId(id: string): boolean {
  return ROOM_ID_RE.test(id);
}

/** Accepts a bare id or a full room URL and returns the normalized id (or null). */
export function parseRoomInput(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  const match = trimmed.match(/([a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3})/);
  return match && isValidRoomId(match[1]) ? match[1] : null;
}

const NAMES = ["Ada", "Linus", "Grace", "Alan", "Margaret", "Dennis", "Barbara", "Ken", "Radia", "Tim"];
const COLORS = ["#7c8cff", "#2dd4bf", "#f472b6", "#fbbf24", "#60a5fa", "#a78bfa", "#34d399", "#fb7185"];

export function randomIdentity() {
  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  return { name: pick(NAMES), color: pick(COLORS) };
}

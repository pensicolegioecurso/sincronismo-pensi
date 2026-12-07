import { createHash } from "node:crypto";

const memoryBuckets = new Map();
const MAX_BUCKETS = 5000;

export function hashIdentifier(value) {
  return createHash("sha256").update(String(value || "")).digest("hex");
}

export function extractClientIp(req) {
  const forwarded = req?.headers?.["x-forwarded-for"];
  const rawForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof rawForwarded === "string" && rawForwarded.trim()) {
    const firstHop = rawForwarded.split(",")[0].trim();
    if (firstHop) return firstHop.slice(0, 64);
  }
  const realIp = req?.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  const remote = req?.socket?.remoteAddress || req?.ip || "unknown";
  return String(remote).slice(0, 64);
}

function pruneMemoryBuckets(now) {
  if (memoryBuckets.size < MAX_BUCKETS) return;
  for (const [key, entry] of memoryBuckets.entries()) {
    if (!entry || now >= entry.resetAt) {
      memoryBuckets.delete(key);
    }
  }
  if (memoryBuckets.size >= MAX_BUCKETS) {
    const excess = memoryBuckets.size - Math.floor(MAX_BUCKETS * 0.75);
    let removed = 0;
    for (const key of memoryBuckets.keys()) {
      memoryBuckets.delete(key);
      removed++;
      if (removed >= excess) break;
    }
  }
}

export function checkMemoryRateLimit({ key, limit, windowMs }) {
  const now = Date.now();
  pruneMemoryBuckets(now);

  const hashedKey = hashIdentifier(key);
  const existing = memoryBuckets.get(hashedKey);

  if (!existing || now >= existing.resetAt) {
    memoryBuckets.set(hashedKey, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function formatWaitTimePt(seconds) {
  const safe = Math.max(1, Math.ceil(Number(seconds) || 1));
  if (safe < 60) return `${safe} segundo${safe === 1 ? "" : "s"}`;
  const minutes = Math.ceil(safe / 60);
  if (minutes < 60) return `${minutes} minuto${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} hora${hours === 1 ? "" : "s"}`;
}

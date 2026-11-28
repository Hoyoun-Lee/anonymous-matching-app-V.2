export type GenderRole = 'man' | 'woman';
export type SideSlot = 'left' | 'right';
export type PaceLevel = 0 | 1 | 2 | 3;
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type TimePreference = 'auto' | TimeOfDay;
export type HandHoldStatus = 'none' | 'requested' | 'holding' | 'rejected';

export interface WalkerState {
  id: string;
  nickname: string;
  gender: GenderRole;
  side: SideSlot;
  accessoryColor: string;
  pace: PaceLevel;
}

export interface HandHoldState {
  status: HandHoldStatus;
  requesterId: string | null;
  cooldownUntil: number;
  lastUpdatedAt: number;
}

export interface ChatBubbleItem {
  id: string;
  senderId: string;
  side: SideSlot;
  nickname: string;
  text: string;
  createdAt: number;
}

export interface RoomSnapshot {
  roomId: string;
  timeOfDay: TimeOfDay;
  walkers: [WalkerState, WalkerState];
  handHold: HandHoldState;
}

export const PACE_LABELS: Record<PaceLevel, string> = {
  0: '멈춤',
  1: '느리게',
  2: '보통',
  3: '빠르게',
};

export const PACE_SPEED_MULTIPLIER: Record<PaceLevel, number> = {
  0: 0,
  1: 0.55,
  2: 1.0,
  3: 1.65,
};

export const HAND_REJECT_COOLDOWN_MS = 6000;

export const MAN_TIE_COLORS = ['#E11D48', '#0284C7', '#F59E0B', '#10B981'] as const;
export const WOMAN_CLIP_COLORS = ['#FB7185', '#38BDF8', '#FBBF24', '#A78BFA'] as const;

const ADJECTIVES = [
  '조용한',
  '다정한',
  '산책하는',
  '밤공기 좋아하는',
  '느긋한',
  '창의적인',
  '반짝이는',
  '사색하는',
  '따뜻한',
  '잔잔한',
  '달빛 아래',
  '소소한',
] as const;

const NOUNS = [
  '판다',
  '고양이',
  '여우',
  '수달',
  '부엉이',
  '다람쥐',
  '고래',
  '펭귄',
  '강아지',
  '토끼',
  '고슴도치',
  '알파카',
] as const;

export function generateNickname(randomFn: () => number = Math.random): string {
  const adj = ADJECTIVES[Math.floor(randomFn() * ADJECTIVES.length) % ADJECTIVES.length];
  const noun = NOUNS[Math.floor(randomFn() * NOUNS.length) % NOUNS.length];
  return `${adj} ${noun}`;
}

export function getTimeOfDayFromHour(hour: number): TimeOfDay {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized >= 6 && normalized < 17) return 'day';
  if (normalized >= 17 && normalized < 20) return 'sunset';
  return 'night';
}

export function getSeoulHour(date: Date = new Date()): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Seoul',
      hour: 'numeric',
      hour12: false,
    }).format(date);
    const parsed = Number.parseInt(formatted, 10);
    if (!Number.isNaN(parsed)) {
      return parsed % 24;
    }
  } catch {
    // Fallback to local hour if Intl timeZone is unavailable
  }
  return date.getHours();
}

export function resolveTimeOfDay(pref: TimePreference, date: Date = new Date()): TimeOfDay {
  if (pref !== 'auto') return pref;
  return getTimeOfDayFromHour(getSeoulHour(date));
}

export function assignAccessoryColors(
  genderA: GenderRole,
  genderB: GenderRole,
  seedIndex: number = 0
): [string, string] {
  const paletteA = genderA === 'man' ? MAN_TIE_COLORS : WOMAN_CLIP_COLORS;
  const paletteB = genderB === 'man' ? MAN_TIE_COLORS : WOMAN_CLIP_COLORS;

  const idxA = Math.abs(seedIndex) % paletteA.length;
  const colorA = paletteA[idxA];

  if (genderA === genderB) {
    const idxB = (idxA + 1) % paletteB.length;
    return [colorA, paletteB[idxB]];
  }

  const idxB = Math.abs(seedIndex + 1) % paletteB.length;
  return [colorA, paletteB[idxB]];
}

export function clampPace(pace: number): PaceLevel {
  if (pace <= 0) return 0;
  if (pace === 1) return 1;
  if (pace === 2) return 2;
  return 3;
}

/**
 * Advances relative longitudinal separation between Left and Right walkers.
 * Returns a value in [-1, 1]:
 *   > 0 means Left walker is ahead of Right walker
 *   < 0 means Right walker is ahead of Left walker
 */
export function stepRelativeLead(
  currentLead: number,
  leftPace: PaceLevel,
  rightPace: PaceLevel,
  holdingHands: boolean,
  dt: number
): number {
  const clampedDt = Math.min(Math.max(dt, 0), 0.1);
  if (holdingHands) {
    // Smoothly bring both walkers side-by-side when holding hands
    const next = currentLead * Math.exp(-5.5 * clampedDt);
    return Math.abs(next) < 0.005 ? 0 : next;
  }

  const speedDiff = PACE_SPEED_MULTIPLIER[leftPace] - PACE_SPEED_MULTIPLIER[rightPace];
  if (Math.abs(speedDiff) < 0.01) {
    // Gently preserve current offset, or very slowly drift closer when both stop
    if (leftPace === 0 && rightPace === 0) {
      return currentLead;
    }
    return currentLead;
  }

  const next = currentLead + speedDiff * 0.42 * clampedDt;
  return Math.max(-1, Math.min(1, next));
}

export function createInitialHandHoldState(now: number = Date.now()): HandHoldState {
  return {
    status: 'none',
    requesterId: null,
    cooldownUntil: 0,
    lastUpdatedAt: now,
  };
}

export type HandAction =
  | { type: 'request'; actorId: string }
  | { type: 'accept'; actorId: string }
  | { type: 'reject'; actorId: string }
  | { type: 'release'; actorId: string }
  | { type: 'cancel'; actorId: string };

export function transitionHandHold(
  state: HandHoldState,
  action: HandAction,
  now: number = Date.now()
): { next: HandHoldState; changed: boolean; error?: string } {
  switch (action.type) {
    case 'request': {
      if (state.status === 'holding' || state.status === 'requested') {
        return { next: state, changed: false };
      }
      if (now < state.cooldownUntil) {
        return {
          next: state,
          changed: false,
          error: '잠시 후 다시 시도해 주세요.',
        };
      }
      return {
        next: {
          status: 'requested',
          requesterId: action.actorId,
          cooldownUntil: 0,
          lastUpdatedAt: now,
        },
        changed: true,
      };
    }

    case 'accept': {
      if (state.status !== 'requested' || state.requesterId === action.actorId) {
        return { next: state, changed: false };
      }
      return {
        next: {
          status: 'holding',
          requesterId: state.requesterId,
          cooldownUntil: 0,
          lastUpdatedAt: now,
        },
        changed: true,
      };
    }

    case 'reject': {
      if (state.status !== 'requested' || state.requesterId === action.actorId) {
        return { next: state, changed: false };
      }
      return {
        next: {
          status: 'rejected',
          requesterId: state.requesterId,
          cooldownUntil: now + HAND_REJECT_COOLDOWN_MS,
          lastUpdatedAt: now,
        },
        changed: true,
      };
    }

    case 'cancel': {
      if (state.status !== 'requested' || state.requesterId !== action.actorId) {
        return { next: state, changed: false };
      }
      return {
        next: {
          status: 'none',
          requesterId: null,
          cooldownUntil: 0,
          lastUpdatedAt: now,
        },
        changed: true,
      };
    }

    case 'release': {
      if (state.status !== 'holding') {
        return { next: state, changed: false };
      }
      return {
        next: {
          status: 'none',
          requesterId: null,
          cooldownUntil: 0,
          lastUpdatedAt: now,
        },
        changed: true,
      };
    }
  }
}

export type ClientToServerEvent =
  | { type: 'join_queue'; nickname: string; gender: GenderRole; pace: PaceLevel }
  | { type: 'leave_queue' }
  | { type: 'set_pace'; pace: PaceLevel }
  | { type: 'chat_message'; text: string }
  | { type: 'hand_request' }
  | { type: 'hand_respond'; accept: boolean }
  | { type: 'hand_cancel' }
  | { type: 'hand_release' }
  | { type: 'leave_room' };

export type ServerToClientEvent =
  | { type: 'welcome'; clientId: string; activeCount: number; serverTimeOfDay: TimeOfDay }
  | { type: 'presence_count'; activeCount: number }
  | { type: 'queue_joined'; position: number }
  | { type: 'queue_left' }
  | { type: 'matched'; room: RoomSnapshot }
  | { type: 'pace_updated'; walkerId: string; pace: PaceLevel; syncedBoth?: boolean }
  | { type: 'chat_message'; bubble: ChatBubbleItem }
  | { type: 'hand_updated'; handHold: HandHoldState; actorId: string }
  | { type: 'partner_left'; reason: 'ended' | 'disconnected' }
  | { type: 'room_closed' }
  | { type: 'error_notice'; message: string };

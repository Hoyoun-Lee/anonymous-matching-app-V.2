import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Hand,
  History,
  LogOut,
  Send,
  Sun,
  Sunset,
  Moon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ChatBubbleItem,
  ClientToServerEvent,
  createInitialHandHoldState,
  GenderRole,
  generateNickname,
  HandHoldState,
  PACE_LABELS,
  PaceLevel,
  resolveTimeOfDay,
  RoomSnapshot,
  ServerToClientEvent,
  TimeOfDay,
  TimePreference,
  WalkerState,
} from './shared/walkLogic';
import { WalkCanvas } from './components/WalkCanvas';
import { SpeechBubbleColumn } from './components/SpeechBubbleColumn';
import { LobbyOverlay } from './components/LobbyOverlay';
import { soundFx } from './utils/soundFx';

type AppMode = 'lobby' | 'waiting' | 'walking' | 'partner_left';

const TIME_PREF_CYCLE: TimePreference[] = ['auto', 'day', 'sunset', 'night'];
const TIME_PREF_LABELS: Record<TimePreference, string> = {
  auto: '자동',
  day: '낮',
  sunset: '노을',
  night: '밤',
};

function getWebSocketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured && configured.trim().length > 0) {
    return configured;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('lobby');
  const [isConnected, setIsConnected] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [activeCount, setActiveCount] = useState(1);

  const [nickname, setNickname] = useState<string>(() => generateNickname());
  const [gender, setGender] = useState<GenderRole>('man');
  const [selfPace, setSelfPace] = useState<PaceLevel>(2);
  const [timePref, setTimePref] = useState<TimePreference>('auto');
  const [roomServerTime, setRoomServerTime] = useState<TimeOfDay | null>(null);

  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [handHold, setHandHold] = useState<HandHoldState>(() => createInitialHandHoldState());
  const [matchedAt, setMatchedAt] = useState<number>(0);
  const [partnerLeftAt, setPartnerLeftAt] = useState<number | null>(null);
  const [partnerLeftReason, setPartnerLeftReason] = useState<'ended' | 'disconnected'>('ended');
  const [lastPartnerSnapshot, setLastPartnerSnapshot] = useState<WalkerState | null>(null);

  const [bubbles, setBubbles] = useState<ChatBubbleItem[]>([]);
  const [draftText, setDraftText] = useState('');
  const [noticeText, setNoticeText] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const wsRef = useRef<WebSocket | null>(null);
  const modeRef = useRef<AppMode>(mode);
  modeRef.current = mode;
  const selfIdRef = useRef<string | null>(clientId);
  selfIdRef.current = clientId;
  const nicknameRef = useRef(nickname);
  nicknameRef.current = nickname;
  const genderRef = useRef(gender);
  genderRef.current = gender;
  const paceRef = useRef(selfPace);
  paceRef.current = selfPace;
  const autostartDoneRef = useRef(false);

  const resolvedTime: TimeOfDay = useMemo(() => {
    if (timePref !== 'auto') return timePref;
    if (mode === 'walking' && roomServerTime) return roomServerTime;
    return resolveTimeOfDay('auto', new Date(nowTick));
  }, [timePref, mode, roomServerTime, nowTick]);

  // Sync document.body.dataset.state for testability
  useEffect(() => {
    document.body.dataset.state = mode;
  }, [mode]);

  // Periodic tick (1s) for bubble fade ages, cooldown countdown, and auto time-of-day
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  // Auto-dismiss transient notice
  useEffect(() => {
    if (!noticeText) return;
    const t = window.setTimeout(() => setNoticeText(null), 3200);
    return () => window.clearTimeout(t);
  }, [noticeText]);

  const sendWs = useCallback((event: ClientToServerEvent) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
      return true;
    }
    return false;
  }, []);

  // WebSocket lifecycle with clean auto-reconnect
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
      };

      ws.onmessage = (ev) => {
        let msg: ServerToClientEvent;
        try {
          msg = JSON.parse(ev.data) as ServerToClientEvent;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'welcome': {
            setClientId(msg.clientId);
            selfIdRef.current = msg.clientId;
            setActiveCount(msg.activeCount);
            if (
              !autostartDoneRef.current &&
              new URLSearchParams(window.location.search).get('autostart') === '1'
            ) {
              autostartDoneRef.current = true;
              ws.send(
                JSON.stringify({
                  type: 'join_queue',
                  nickname: nicknameRef.current,
                  gender: genderRef.current,
                  pace: paceRef.current,
                } satisfies ClientToServerEvent)
              );
            }
            break;
          }

          case 'presence_count': {
            setActiveCount(msg.activeCount);
            break;
          }

          case 'queue_joined': {
            setMode('waiting');
            setRoom(null);
            setHandHold(createInitialHandHoldState());
            setPartnerLeftAt(null);
            setLastPartnerSnapshot(null);
            setBubbles([]);
            break;
          }

          case 'queue_left': {
            if (modeRef.current === 'waiting') {
              setMode('lobby');
            }
            break;
          }

          case 'matched': {
            setRoom(msg.room);
            setRoomServerTime(msg.room.timeOfDay);
            setHandHold(msg.room.handHold);
            setMatchedAt(Date.now());
            setPartnerLeftAt(null);
            setLastPartnerSnapshot(null);
            setBubbles([]);
            setShowHistory(false);
            setMode('walking');
            soundFx.playMatched();
            break;
          }

          case 'pace_updated': {
            setRoom((prev) => {
              if (!prev) return prev;
              const updatedWalkers = prev.walkers.map((w) => {
                if (msg.syncedBoth || w.id === msg.walkerId) {
                  return { ...w, pace: msg.pace };
                }
                return w;
              }) as [WalkerState, WalkerState];
              return { ...prev, walkers: updatedWalkers };
            });
            if (msg.syncedBoth || msg.walkerId === selfIdRef.current) {
              setSelfPace(msg.pace);
            }
            break;
          }

          case 'chat_message': {
            setBubbles((prev) => [...prev.slice(-49), msg.bubble]);
            soundFx.playBubble();
            break;
          }

          case 'hand_updated': {
            setHandHold(msg.handHold);
            setRoom((prev) => (prev ? { ...prev, handHold: msg.handHold } : prev));
            if (msg.handHold.status === 'requested') {
              soundFx.playHandRequest();
            } else if (msg.handHold.status === 'holding') {
              soundFx.playHandAccepted();
              setNoticeText('발걸음을 맞추며 손을 잡았어요.');
            } else if (msg.handHold.status === 'rejected') {
              soundFx.playHandRejected();
              if (msg.handHold.requesterId === selfIdRef.current) {
                setNoticeText('상대방이 조심스럽게 손을 뿌리쳤어요.');
              }
            } else if (msg.handHold.status === 'none' && msg.actorId !== selfIdRef.current) {
              setNoticeText('상대방이 손을 놓았어요.');
            }
            break;
          }

          case 'partner_left': {
            setRoom((prev) => {
              if (prev) {
                const partner = prev.walkers.find((w) => w.id !== selfIdRef.current) ?? null;
                setLastPartnerSnapshot(partner);
              }
              return null;
            });
            setHandHold(createInitialHandHoldState());
            setPartnerLeftReason(msg.reason);
            setPartnerLeftAt(Date.now());
            setMode('partner_left');
            soundFx.playPartnerLeft();
            break;
          }

          case 'room_closed': {
            setRoom(null);
            setHandHold(createInitialHandHoldState());
            setMode('lobby');
            break;
          }

          case 'error_notice': {
            setNoticeText(msg.message);
            break;
          }
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connect, 1500);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const handleStartWalk = useCallback(() => {
    const sent = sendWs({
      type: 'join_queue',
      nickname,
      gender,
      pace: selfPace,
    });
    if (!sent) {
      setNoticeText('서버에 연결 중입니다. 잠시만 기다려 주세요.');
    }
  }, [sendWs, nickname, gender, selfPace]);

  const handleChangePace = useCallback(
    (nextPace: PaceLevel) => {
      setSelfPace(nextPace);
      if (mode === 'walking') {
        sendWs({ type: 'set_pace', pace: nextPace });
      }
    },
    [mode, sendWs]
  );

  // Keyboard ArrowUp / ArrowDown for walking pace
  useEffect(() => {
    if (mode !== 'waiting' && mode !== 'walking') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const next = Math.min(3, paceRef.current + 1) as PaceLevel;
        if (next !== paceRef.current) handleChangePace(next);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = Math.max(0, paceRef.current - 1) as PaceLevel;
        if (next !== paceRef.current) handleChangePace(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, handleChangePace]);

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed) return;

    if (mode === 'waiting') {
      // Solo practice bubble while waiting in queue
      const practiceBubble: ChatBubbleItem = {
        id: `${Date.now()}-${Math.random()}`,
        senderId: clientId ?? 'self',
        side: 'left',
        nickname,
        text: trimmed.slice(0, 160),
        createdAt: Date.now(),
      };
      setBubbles((prev) => [...prev.slice(-49), practiceBubble]);
      soundFx.playBubble();
      setDraftText('');
      return;
    }

    if (mode === 'walking') {
      sendWs({ type: 'chat_message', text: trimmed });
      setDraftText('');
    }
  };

  const handleEndWalk = () => {
    if (mode === 'waiting') {
      sendWs({ type: 'leave_queue' });
      setMode('lobby');
    } else if (mode === 'walking') {
      sendWs({ type: 'leave_room' });
      setRoom(null);
      setHandHold(createInitialHandHoldState());
      setMode('lobby');
    } else {
      setMode('lobby');
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundFx.setMuted(next);
  };

  const handleCycleTimePref = () => {
    const idx = TIME_PREF_CYCLE.indexOf(timePref);
    setTimePref(TIME_PREF_CYCLE[(idx + 1) % TIME_PREF_CYCLE.length]);
  };

  const partnerWalker = useMemo(() => {
    if (!room || !clientId) return null;
    return room.walkers.find((w) => w.id !== clientId) ?? null;
  }, [room, clientId]);

  const leftBubbles = useMemo(
    () => bubbles.filter((b) => b.side === 'left'),
    [bubbles]
  );
  const rightBubbles = useMemo(
    () => bubbles.filter((b) => b.side === 'right'),
    [bubbles]
  );

  const cooldownRemainSec = Math.max(0, Math.ceil((handHold.cooldownUntil - nowTick) / 1000));
  const isIncomingHandRequest =
    mode === 'walking' &&
    handHold.status === 'requested' &&
    handHold.requesterId !== null &&
    handHold.requesterId !== clientId;
  const isOutgoingHandRequest =
    mode === 'walking' &&
    handHold.status === 'requested' &&
    handHold.requesterId === clientId;
  const isHoldingHands = mode === 'walking' && handHold.status === 'holding';

  const isDarkSky = resolvedTime !== 'day';
  const hudPillSurface = isDarkSky
    ? 'bg-slate-950/72 text-slate-100 border border-slate-700/70'
    : 'bg-white/88 text-slate-900 border border-slate-200/85 shadow-sm';

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden select-none">
      {/* 2.5D Perspective Road & Stick-Figure World */}
      <WalkCanvas
        mode={mode}
        timeOfDay={resolvedTime}
        selfId={clientId}
        selfNickname={nickname}
        selfGender={gender}
        selfPace={selfPace}
        walkers={room?.walkers ?? null}
        handHold={handHold}
        matchedAt={matchedAt}
        partnerLeftAt={partnerLeftAt}
        lastPartnerSnapshot={lastPartnerSnapshot}
      />

      {mode === 'lobby' && (
        <LobbyOverlay
          nickname={nickname}
          onRerollNickname={() => setNickname(generateNickname())}
          gender={gender}
          onSelectGender={setGender}
          timePref={timePref}
          resolvedTime={resolvedTime}
          onChangeTimePref={setTimePref}
          activeCount={activeCount}
          isConnected={isConnected}
          onStartWalk={handleStartWalk}
        />
      )}

      {mode !== 'lobby' && (
        <>
          {/* Top Compact HUD Bar (pointer-events-none wrapper, pointer-events-auto on buttons) */}
          <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-6 pt-3">
            <div
              className={`pointer-events-auto px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium truncate max-w-[54vw] ${hudPillSurface}`}
            >
              {mode === 'waiting' && (
                <span>함께 걸을 사람을 찾는 중 · {nickname}</span>
              )}
              {mode === 'walking' && partnerWalker && (
                <span>
                  {partnerWalker.nickname}님과 산책 중
                  {isHoldingHands ? ' · 손 잡음' : ''}
                </span>
              )}
              {mode === 'partner_left' && (
                <span>산책이 종료되었습니다</span>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCycleTimePref}
                aria-label={`시간대 변경 (현재 ${TIME_PREF_LABELS[timePref]})`}
                className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${hudPillSurface}`}
              >
                {resolvedTime === 'day' ? (
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                ) : resolvedTime === 'sunset' ? (
                  <Sunset className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{TIME_PREF_LABELS[timePref]}</span>
              </button>

              {bubbles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  aria-label="대화 기록 보기"
                  className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${hudPillSurface}`}
                >
                  <History className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">기록</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? '효과음 켜기' : '효과음 끄기'}
                className={`min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center cursor-pointer ${hudPillSurface}`}
              >
                {isMuted ? (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={handleEndWalk}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${hudPillSurface}`}
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{mode === 'waiting' ? '대기 취소' : '산책 끝내기'}</span>
              </button>
            </div>
          </header>

          {/* Transient Toast Notice */}
          {noticeText && (
            <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-900/88 text-white shadow-lg whitespace-nowrap">
              {noticeText}
            </div>
          )}

          {/* Outer Left & Right Speech Bubble Columns (Center corridor stays completely clear) */}
          <SpeechBubbleColumn
            side="left"
            bubbles={leftBubbles}
            now={nowTick}
            pace={selfPace}
            timeOfDay={resolvedTime}
          />
          <SpeechBubbleColumn
            side="right"
            bubbles={rightBubbles}
            now={nowTick}
            pace={partnerWalker?.pace ?? selfPace}
            timeOfDay={resolvedTime}
          />

          {/* Optional Slide-up Log Drawer if user wants to re-read faded lines */}
          {showHistory && (
            <aside
              aria-label="지나간 대화 기록"
              className={`fixed top-16 right-3 sm:right-6 z-40 w-[min(92vw,340px)] max-h-[52dvh] rounded-2xl p-4 flex flex-col shadow-2xl ${hudPillSurface}`}
            >
              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-current/15">
                <h2 className="text-sm font-semibold">산책 중 나눈 말</h2>
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  aria-label="대화 기록 닫기"
                  className="min-h-[40px] min-w-[40px] rounded-lg inline-flex items-center justify-center hover:bg-current/10 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="overflow-y-auto space-y-2 text-xs sm:text-sm pr-1">
                {bubbles.map((b) => (
                  <div key={b.id} className="leading-relaxed">
                    <span className="font-semibold opacity-75">{b.nickname}: </span>
                    <span>{b.text}</span>
                  </div>
                ))}
              </div>
            </aside>
          )}

          {/* Incoming Hand-Hold Request Prompt */}
          {isIncomingHandRequest && partnerWalker && (
            <div className="fixed bottom-32 sm:bottom-36 left-1/2 -translate-x-1/2 z-30 w-[min(92vw,360px)]">
              <div className={`rounded-2xl p-3.5 shadow-xl text-center ${hudPillSurface}`}>
                <p className="text-xs sm:text-sm font-medium mb-2.5">
                  {partnerWalker.nickname}님이 슬쩍 손을 내밀었어요
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'hand_respond', accept: true })}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                  >
                    그대로 있기
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'hand_respond', accept: false })}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-rose-500/90 text-white hover:bg-rose-500 cursor-pointer whitespace-nowrap"
                  >
                    뿌리치기
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Partner Disconnected / Ended Notice */}
          {mode === 'partner_left' && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-[min(94vw,460px)]">
              <div className={`rounded-2xl p-5 shadow-2xl text-center ${hudPillSurface}`}>
                <h2 className="font-display text-lg font-bold mb-1">
                  {partnerLeftReason === 'disconnected'
                    ? '상대방과의 연결이 끊겼어요'
                    : '상대방이 먼저 산책을 마쳤어요'}
                </h2>
                <p className="text-xs sm:text-sm opacity-80 mb-4">
                  같이 걷던 상대방이 발걸음을 멈추고 사라졌습니다.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleStartWalk}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                  >
                    새 상대 찾기
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('lobby')}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium border border-current/25 hover:bg-current/10 cursor-pointer whitespace-nowrap"
                  >
                    처음으로
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Controls: Pace, Hand-Hold Action & Chat Input */}
          {(mode === 'waiting' || mode === 'walking') && (
            <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-30 flex flex-col items-center gap-2 px-3 sm:px-6 pb-3 sm:pb-5">
              {/* Pace + Hand Hold Strip */}
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 w-full max-w-[680px]">
                <div
                  role="group"
                  aria-label="걸음 속도 조절"
                  className={`inline-flex items-center p-1 rounded-xl ${hudPillSurface}`}
                >
                  {([0, 1, 2, 3] as PaceLevel[]).map((level) => {
                    const active = selfPace === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => handleChangePace(level)}
                        aria-pressed={active}
                        className={`min-h-[40px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? isDarkSky
                              ? 'bg-amber-300 text-slate-950 font-semibold'
                              : 'bg-slate-900 text-white font-semibold'
                            : 'hover:bg-current/10'
                        }`}
                      >
                        {PACE_LABELS[level]}
                      </button>
                    );
                  })}
                </div>

                {mode === 'walking' && (
                  <>
                    {isHoldingHands ? (
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'hand_release' })}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-300 text-slate-950 hover:bg-amber-200 inline-flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap"
                      >
                        <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>손 놓기</span>
                      </button>
                    ) : isOutgoingHandRequest ? (
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'hand_cancel' })}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${hudPillSurface}`}
                      >
                        <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>손 거두기</span>
                      </button>
                    ) : !isIncomingHandRequest ? (
                      <button
                        type="button"
                        disabled={cooldownRemainSec > 0}
                        onClick={() => sendWs({ type: 'hand_request' })}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 ${hudPillSurface}`}
                      >
                        <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {cooldownRemainSec > 0 ? `손잡기 (${cooldownRemainSec}초)` : '손잡기'}
                        </span>
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              {/* Chat Input Bar */}
              <form
                onSubmit={handleSendMessage}
                className={`pointer-events-auto flex items-center gap-2 w-full max-w-[680px] p-1.5 rounded-2xl shadow-lg ${hudPillSurface}`}
              >
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  maxLength={160}
                  aria-label="대화 메시지 입력"
                  placeholder={
                    mode === 'waiting'
                      ? '기다리는 동안 혼잣말로 말풍선을 테스트해 보세요...'
                      : '나란히 걸으며 건넬 말을 적어보세요...'
                  }
                  className="flex-1 min-w-0 min-h-[44px] px-3 bg-transparent text-sm focus:outline-none placeholder:opacity-55"
                />
                <button
                  type="submit"
                  disabled={!draftText.trim()}
                  aria-label="전송"
                  className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                    isDarkSky
                      ? 'bg-amber-300 text-slate-950 hover:bg-amber-200'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  <span>전송</span>
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}

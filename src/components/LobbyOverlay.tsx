import { useEffect } from 'react';
import { RefreshCw, ArrowRight } from 'lucide-react';
import { GenderRole, TimeOfDay, TimePreference } from '../shared/walkLogic';

interface LobbyOverlayProps {
  nickname: string;
  onRerollNickname: () => void;
  gender: GenderRole;
  onSelectGender: (gender: GenderRole) => void;
  timePref: TimePreference;
  resolvedTime: TimeOfDay;
  onChangeTimePref: (pref: TimePreference) => void;
  activeCount: number;
  isConnected: boolean;
  onStartWalk: () => void;
}

function CharacterPreviewSvg({
  gender,
  darkSurface,
}: {
  gender: GenderRole;
  darkSurface: boolean;
}) {
  const accent = gender === 'man' ? '#E11D48' : '#FB7185';
  const stroke = darkSurface ? '#F8FAFC' : '#1E293B';
  const headFill = '#FFFFFF';
  const hairFill = darkSurface ? '#94A3B8' : '#334155';

  return (
    <svg viewBox="0 0 64 76" className="w-11 h-12 shrink-0" aria-hidden="true">
      {/* Body & Limbs */}
      <line x1="32" y1="28" x2="32" y2="50" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
      {gender === 'woman' && (
        <polygon
          points="27,41 37,41 42,52 22,52"
          fill={darkSurface ? 'rgba(248,250,252,0.16)' : 'rgba(30,41,59,0.12)'}
          stroke={stroke}
          strokeWidth="2.2"
        />
      )}
      <line x1="32" y1="31" x2="22" y2="45" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
      <line x1="32" y1="31" x2="42" y2="45" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
      <line x1="29" y1="50" x2="26" y2="69" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
      <line x1="35" y1="50" x2="38" y2="69" stroke={stroke} strokeWidth="3" strokeLinecap="round" />

      {/* Necktie / Scarf for Zolaman */}
      {gender === 'man' && (
        <polygon
          points="32,29 39,36 42,48 36,49 33,36"
          fill={accent}
          stroke="#0F172A"
          strokeWidth="1.2"
        />
      )}

      {/* Head */}
      <circle cx="32" cy="18" r="9.5" fill={headFill} stroke="#0F172A" strokeWidth="2.2" />

      {gender === 'woman' ? (
        <>
          <path d="M29 21 Q32 32 33 37 Q37 29 35 21 Z" fill={hairFill} />
          <ellipse
            cx="39.5"
            cy="14.5"
            rx="4"
            ry="2.3"
            transform="rotate(-22 39.5 14.5)"
            fill={accent}
            stroke="#0F172A"
            strokeWidth="1.1"
          />
          <ellipse
            cx="34.5"
            cy="12.5"
            rx="3.4"
            ry="2"
            transform="rotate(18 34.5 12.5)"
            fill={accent}
            stroke="#0F172A"
            strokeWidth="1.1"
          />
        </>
      ) : (
        <path
          d="M29 8.5 L32 4.5 L35 8.5"
          fill="none"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

const TIME_OPTIONS: { id: TimePreference; label: string }[] = [
  { id: 'auto', label: '현재 시간' },
  { id: 'day', label: '낮' },
  { id: 'sunset', label: '노을' },
  { id: 'night', label: '밤' },
];

export function LobbyOverlay({
  nickname,
  onRerollNickname,
  gender,
  onSelectGender,
  timePref,
  resolvedTime,
  onChangeTimePref,
  activeCount,
  isConnected,
  onStartWalk,
}: LobbyOverlayProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT') return;
        e.preventDefault();
        onStartWalk();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onStartWalk]);

  const isNight = resolvedTime === 'night';
  const isDarkTheme = resolvedTime !== 'day';
  const cardSurface = isNight
    ? 'bg-slate-950/84 text-slate-100 border border-slate-700/70'
    : resolvedTime === 'sunset'
      ? 'bg-stone-950/78 text-amber-50 border border-amber-200/25'
      : 'bg-white/92 text-slate-900 border border-slate-200/90';

  const mutedText = isNight
    ? 'text-slate-300'
    : resolvedTime === 'sunset'
      ? 'text-amber-100/80'
      : 'text-slate-600';

  const subSurface = isNight
    ? 'bg-slate-900/78 border-slate-700/70'
    : resolvedTime === 'sunset'
      ? 'bg-stone-900/65 border-amber-200/20'
      : 'bg-slate-50/95 border-slate-200/80';

  return (
    <div className="relative z-10 flex flex-col items-center justify-center h-full px-4 py-6">
      <main
        className={`w-full max-w-[440px] rounded-2xl p-6 sm:p-7 shadow-2xl transition-colors duration-300 ${cardSurface}`}
      >
        <div className="space-y-1.5 text-center mb-6">
          <div className={`text-xs font-medium tracking-wide ${mutedText}`}>
            <span>1:1 익명 산책 채팅</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono-num">
              {isConnected ? `현재 산책로 접속 ${activeCount}명` : '서버 연결 중'}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
            나란히 걸으며 대화할까요
          </h1>
          <p className={`text-sm leading-relaxed ${mutedText}`}>
            목적지 없이 길을 따라 걸으며 말풍선을 띄우고,
            <br className="hidden sm:inline" /> 원하면 발걸음을 맞춰보세요.
          </p>
        </div>

        {/* Nickname Row */}
        <div className={`rounded-xl border px-4 py-3 mb-4 flex items-center justify-between gap-3 ${subSurface}`}>
          <div className="min-w-0">
            <div className={`text-xs ${mutedText}`}>내 산책 닉네임</div>
            <div className="text-base font-semibold truncate">{nickname}</div>
          </div>
          <button
            type="button"
            onClick={onRerollNickname}
            aria-label="닉네임 다시 뽑기"
            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 border border-current/20 hover:bg-current/10 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>바꾸기</span>
          </button>
        </div>

        {/* Character Selection */}
        <div className="mb-4">
          <div className={`text-xs font-medium mb-2 ${mutedText}`}>산책 캐릭터 선택</div>
          <div className="grid grid-cols-2 gap-2.5">
            {(['man', 'woman'] as const).map((role) => {
              const selected = gender === role;
              const title = role === 'man' ? '졸라맨' : '졸라걸';
              const detail = role === 'man' ? '넥타이 포인트' : '머리핀 포인트';
              const usesDarkSvg = isDarkTheme ? true : selected;

              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => onSelectGender(role)}
                  aria-pressed={selected}
                  className={`min-h-[44px] rounded-xl border p-3 flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                    selected
                      ? isDarkTheme
                        ? 'bg-amber-400/20 border-amber-300 text-white shadow-sm'
                        : 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : `${subSurface} hover:border-current/40`
                  }`}
                >
                  <CharacterPreviewSvg gender={role} darkSurface={usesDarkSvg} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold whitespace-nowrap">{title}</div>
                    <div
                      className={`text-[11px] whitespace-nowrap ${
                        selected ? 'opacity-85' : mutedText
                      }`}
                    >
                      {detail}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Time of day preview selector */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-1.5">
            <span className={`text-xs font-medium ${mutedText}`}>하늘 시간대</span>
            <span className={`text-xs ${mutedText}`}>
              {resolvedTime === 'day' ? '낮 산책로' : resolvedTime === 'sunset' ? '노을 산책로' : '밤 가로등 거리'}
            </span>
          </div>
          <div className={`grid grid-cols-4 gap-1 p-1 rounded-xl border ${subSurface}`}>
            {TIME_OPTIONS.map((opt) => {
              const active = timePref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTimePref(opt.id)}
                  aria-pressed={active}
                  className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? isDarkTheme
                        ? 'bg-amber-300 text-slate-950 font-semibold'
                        : 'bg-slate-900 text-white font-semibold'
                      : 'hover:bg-current/10'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          data-start="true"
          disabled={!isConnected}
          onClick={onStartWalk}
          className={`w-full min-h-[48px] px-5 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-50 ${
            isDarkTheme
              ? 'bg-amber-300 text-slate-950 hover:bg-amber-200'
              : 'bg-slate-900 text-white hover:bg-slate-800'
          }`}
        >
          <span>산책 시작하기</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>

        <p className={`mt-3 text-center text-[11.5px] ${mutedText}`}>
          위/아래 화살표 또는 터치로 속도 조절 · Enter로 말풍선 전송
        </p>
      </main>
    </div>
  );
}

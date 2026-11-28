import { ChatBubbleItem, PaceLevel, SideSlot, TimeOfDay } from '../shared/walkLogic';

interface SpeechBubbleColumnProps {
  side: SideSlot;
  bubbles: ChatBubbleItem[];
  now: number;
  pace: PaceLevel;
  timeOfDay: TimeOfDay;
}

const BASE_LIFETIME_MS = 18000;

export function SpeechBubbleColumn({
  side,
  bubbles,
  now,
  pace,
  timeOfDay,
}: SpeechBubbleColumnProps) {
  // Faster walking gently shortens linger time so words drift past with the breeze
  const lifetimeMs =
    pace === 3 ? BASE_LIFETIME_MS * 0.72 : pace === 1 ? BASE_LIFETIME_MS * 1.15 : BASE_LIFETIME_MS;

  const visible = bubbles
    .filter((b) => now - b.createdAt < lifetimeMs)
    .slice(-5);

  if (visible.length === 0) return null;

  const isNight = timeOfDay === 'night';
  const alignClass = side === 'left' ? 'left-3 sm:left-8 items-start' : 'right-3 sm:right-8 items-end';

  return (
    <div
      data-testid={`bubble-column-${side}`}
      className={`pointer-events-none fixed bottom-36 sm:bottom-40 z-20 flex flex-col justify-end gap-2 max-h-[38dvh] w-[41vw] max-w-[270px] sm:max-w-[310px] overflow-hidden bubble-fade-mask ${alignClass}`}
    >
      {visible.map((item, idx) => {
        const age = now - item.createdAt;
        const ageProgress = Math.min(1, Math.max(0, age / lifetimeMs));
        // Top-most older bubbles fade progressively; newest bubble stays crisp until late
        const stackFade = idx === 0 && visible.length >= 4 ? 0.52 : idx === 1 && visible.length >= 5 ? 0.76 : 1;
        const timeFade = ageProgress > 0.65 ? Math.max(0, 1 - (ageProgress - 0.65) / 0.35) : 1;
        const opacity = Math.min(stackFade, timeFade);

        const bubbleSurface = isNight
          ? 'bg-slate-900/80 text-slate-100 border border-slate-700/70 shadow-lg shadow-slate-950/30'
          : timeOfDay === 'sunset'
            ? 'bg-stone-900/75 text-amber-50 border border-amber-200/20 shadow-lg shadow-stone-950/20'
            : 'bg-white/92 text-slate-900 border border-slate-200/80 shadow-md shadow-slate-900/10';

        const tailCorner = side === 'left' ? 'rounded-bl-sm' : 'rounded-br-sm';

        return (
          <div
            key={item.id}
            style={{ opacity, transition: 'opacity 300ms ease-out' }}
            className={`animate-bubble-in px-3.5 py-2 rounded-2xl text-[13.5px] sm:text-sm leading-relaxed break-words max-w-full ${tailCorner} ${bubbleSurface}`}
          >
            {item.text}
          </div>
        );
      })}
    </div>
  );
}

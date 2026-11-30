import React, { useRef } from 'react';

interface ResizeHandleProps {
  direction: 'horizontal' | 'vertical';
  value: number;
  min: number;
  max: number;
  onChange: (nextValue: number) => void;
  onReset?: () => void;
  label: string;
}

export default function ResizeHandle({
  direction,
  value,
  min,
  max,
  onChange,
  onReset,
  label
}: ResizeHandleProps) {
  const startPosRef = useRef(0);
  const startValRef = useRef(value);

  const clamp = (val: number) => Math.max(min, Math.min(max, val));

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    startPosRef.current = direction === 'horizontal' ? e.clientY : e.clientX;
    startValRef.current = value;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const currentPos = direction === 'horizontal' ? moveEvent.clientY : moveEvent.clientX;
      const delta = currentPos - startPosRef.current;
      onChange(clamp(startValRef.current + delta));
    };

    const handlePointerUp = () => {
      target.releasePointerCapture(e.pointerId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 16;
    if (direction === 'horizontal') {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        onChange(clamp(value + step));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onChange(clamp(value - step));
      } else if (e.key === 'Home') {
        e.preventDefault();
        onChange(min);
      } else if (e.key === 'End') {
        e.preventDefault();
        onChange(max);
      }
    } else {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        onChange(clamp(value + step));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onChange(clamp(value - step));
      } else if (e.key === 'Home') {
        e.preventDefault();
        onChange(min);
      } else if (e.key === 'End') {
        e.preventDefault();
        onChange(max);
      }
    }
  };

  if (direction === 'horizontal') {
    return (
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onDoubleClick={onReset}
        onKeyDown={handleKeyDown}
        title="Drag to resize · Double-click to reset · Arrow keys to adjust"
        className="hidden lg:flex group h-3.5 w-full items-center justify-center cursor-row-resize select-none touch-none transition-colors"
      >
        <div className="w-16 h-1 rounded-full bg-[#CBD5E1] dark:bg-[#3F3F46] group-hover:bg-[#2563EB] dark:group-hover:bg-[#60A5FA] group-focus-visible:bg-[#2563EB] transition-colors" />
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      title="Drag to resize · Double-click to reset · Arrow keys to adjust"
      className="hidden lg:flex w-3 h-full items-center justify-center cursor-col-resize select-none touch-none bg-[#E5E7EB]/70 dark:bg-[#1A1A20] hover:bg-[#DBEAFE] dark:hover:bg-[#27272A] border-x border-[#D1D5DB] dark:border-[#32323B] transition-colors shrink-0 group"
    >
      <div className="h-14 w-1 rounded-full bg-[#9CA3AF] dark:bg-[#52525B] group-hover:bg-[#2563EB] dark:group-hover:bg-[#60A5FA] group-focus-visible:bg-[#2563EB] transition-colors" />
    </div>
  );
}

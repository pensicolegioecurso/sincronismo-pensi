import { useRef } from "react";

export default function BottomSheetHandle({ onClose }) {
  const pointerStart = useRef(null);

  return (
    <div
      className="flex shrink-0 justify-center pt-3"
      aria-hidden="true"
      onPointerDown={(event) => {
        pointerStart.current = { x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={(event) => {
        const start = pointerStart.current;
        pointerStart.current = null;
        if (!start) return;
        const deltaY = event.clientY - start.y;
        const deltaX = event.clientX - start.x;
        if (deltaY > 60 && deltaY > Math.abs(deltaX)) onClose();
      }}
      onPointerCancel={() => {
        pointerStart.current = null;
      }}
      style={{ touchAction: "none" }}
    >
      <span className="h-1.5 w-12 cursor-grab rounded-full bg-gray-300 active:cursor-grabbing" />
    </div>
  );
}

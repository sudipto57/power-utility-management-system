import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import Button from './Button';

const BOX = 256; // the square preview on screen, in pixels
const SIZE = 320; // the saved picture: a 320 x 320 JPEG (about 30-80 KB)
const MAX_ZOOM = 3;

/** Keeps a number between min and max */
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Pop-up to crop a new profile picture before it is saved.
 * Drag the picture to move it, use the slider to zoom. "Save picture" gives back
 * the square that is visible in the frame, as a 320 x 320 JPEG data URL.
 * <PhotoCropper file={file} onCancel={...} onDone={(dataUrl) => ...} />
 */
export default function PhotoCropper({ file, onCancel, onDone, saving = false }) {
  const [image, setImage] = useState(null); // the loaded <img>
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 }); // how far the picture is moved from the middle
  const drag = useRef(null); // where the drag started

  // Load the chosen file into an <img>
  useEffect(() => {
    let active = true; // ignore a picture that finishes loading after the pop-up closed
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => active && setImage(img);
    img.onerror = () => active && setFailed(true); // not a picture the browser can read
    img.src = url;
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // Size of the picture on screen: it always covers the whole frame
  const baseScale = image ? BOX / Math.min(image.naturalWidth, image.naturalHeight) : 1;
  const scale = baseScale * zoom;
  const shownWidth = image ? image.naturalWidth * scale : BOX;
  const shownHeight = image ? image.naturalHeight * scale : BOX;

  // The picture may not move so far that an empty edge shows in the frame
  const limitOffset = (x, y, width = shownWidth, height = shownHeight) => ({
    x: clamp(x, -(width - BOX) / 2, (width - BOX) / 2),
    y: clamp(y, -(height - BOX) / 2, (height - BOX) / 2),
  });

  const changeZoom = (event) => {
    const next = Number(event.target.value);
    setZoom(next);
    // zooming out can leave an empty edge, so pull the picture back in
    setOffset((old) => limitOffset(old.x, old.y, image.naturalWidth * baseScale * next, image.naturalHeight * baseScale * next));
  };

  const startDrag = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startY: event.clientY, from: offset };
  };

  const moveDrag = (event) => {
    if (!drag.current) return;
    const { startX, startY, from } = drag.current;
    setOffset(limitOffset(from.x + event.clientX - startX, from.y + event.clientY - startY));
  };

  const endDrag = () => {
    drag.current = null;
  };

  // Cut the square that is visible in the frame out of the full-size picture
  const save = () => {
    const side = BOX / scale; // the frame's size in the picture's own pixels
    const sourceX = (shownWidth / 2 - BOX / 2 - offset.x) / scale;
    const sourceY = (shownHeight / 2 - BOX / 2 - offset.y) / scale;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // see-through PNG parts become white, not black
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(image, sourceX, sourceY, side, side, 0, 0, SIZE, SIZE);
    onDone(canvas.toDataURL('image/jpeg', 0.85));
  };

  return (
    <Modal
      open
      onClose={saving ? undefined : onCancel}
      title="Crop your picture"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button variant="accent" icon="check" onClick={save} loading={saving} disabled={!image}>
            Save picture
          </Button>
        </>
      }
    >
      {failed ? (
        <p className="text-sm font-semibold text-rose-600">This picture could not be read. Please try another one.</p>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <p className="text-center text-xs font-semibold text-sand-500">Drag the picture to move it. Use the slider to zoom.</p>
          {/* The frame: only the part inside it is saved */}
          <div
            className="keep-dark relative cursor-grab touch-none select-none overflow-hidden rounded-3xl bg-sand-100 ring-2 ring-orange-300 active:cursor-grabbing"
            style={{ width: BOX, height: BOX }}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {image && (
              <img
                src={image.src}
                alt="Your new profile picture"
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{
                  width: shownWidth,
                  height: shownHeight,
                  left: (BOX - shownWidth) / 2 + offset.x,
                  top: (BOX - shownHeight) / 2 + offset.y,
                }}
              />
            )}
          </div>
          <label className="flex w-full items-center gap-3 text-xs font-bold text-sand-600">
            Zoom
            <input
              type="range"
              min="1"
              max={MAX_ZOOM}
              step="0.01"
              value={zoom}
              onChange={changeZoom}
              disabled={!image}
              className="flex-1 accent-orange-500"
            />
          </label>
        </div>
      )}
    </Modal>
  );
}

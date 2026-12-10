const COLORS = ["#ffd900", "#1f4fa6", "#4f86d6", "#10b981", "#f43f5e", "#ffffff"];
const PIECES = 140;

/** Semburan confetti dari kedua sisi bawah layar. Mengembalikan fungsi untuk menghentikannya. */
export function launchConfetti(onDone?: () => void): () => void {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:60";
  document.body.append(layer);

  const { innerWidth: w, innerHeight: h } = window;
  const animations = Array.from({ length: PIECES }, (_, i) => {
    const left = i % 2 === 0;
    const size = 6 + Math.random() * 6;
    const piece = document.createElement("i");
    piece.style.cssText =
      `position:absolute;top:100%;left:${left ? 0 : 100}%;width:${size}px;height:${size * 1.6}px;opacity:0;` +
      `border-radius:2px;background:${COLORS[i % COLORS.length]};box-shadow:0 0 1px rgb(0 0 0/.35)`;
    layer.append(piece);

    const x = (left ? 1 : -1) * Math.random() * w * 0.8;
    const peak = -h * (0.45 + Math.random() * 0.55);
    const spin = (Math.random() - 0.5) * 1440;
    const at = (dx: number, dy: number, turn: number) =>
      `translate(${dx}px,${dy}px) rotate(${spin * turn}deg) rotateX(${spin * turn * 2}deg)`;
    return piece.animate(
      [
        { transform: at(0, 0, 0), opacity: 1, easing: "cubic-bezier(.1,.7,.4,1)" },
        { transform: at(x, peak, 0.4), opacity: 1, offset: 0.3, easing: "cubic-bezier(.4,0,.8,.7)" },
        { transform: at(x * 1.15, 40, 1), opacity: 1 },
      ],
      { duration: 2800 + Math.random() * 1700, delay: Math.random() * 500 },
    );
  });

  let stopped = false;
  const stop = () => {
    stopped = true;
    layer.remove();
  };
  void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
    if (stopped) return;
    stop();
    onDone?.();
  });
  return stop;
}

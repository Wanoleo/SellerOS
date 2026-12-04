export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <img
      src="/selleros-mark.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className="selleros-brand-mark"
    />
  );
}

import { hueFor } from '../lib/color';
import { getMeta, useMetaVersion } from '../lib/meta';

export function AppIcon({ exe, name, size = 20 }: { exe: string | null; name: string; size?: number }) {
  useMetaVersion();
  const meta = getMeta(exe);
  if (meta?.icon) {
    return <img className="app-icon" src={meta.icon} width={size} height={size} alt="" draggable={false} />;
  }
  const letter = (name.replace(/[^\p{L}\p{N}]/gu, '')[0] ?? '?').toUpperCase();
  const hue = hueFor(name.toLowerCase());
  return (
    <span
      className="app-icon letter"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.55,
        background: `linear-gradient(135deg, hsl(${hue} 70% 58%), hsl(${(hue + 40) % 360} 70% 46%))`,
      }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}

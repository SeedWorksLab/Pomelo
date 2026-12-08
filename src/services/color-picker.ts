export function rgbAt(hue: number, saturation: number, brightness: number): string {
  const channel = (offset: number) => {
    const position = (offset + hue * 6) % 6;
    const value = brightness * (1 - saturation * Math.max(0, Math.min(position, 4 - position, 1)));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

export function wheelPosition(x: number, y: number, size: number) {
  const dx = x / size * 2 - 1, dy = y / size * 2 - 1;
  return { hue: (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1, saturation: Math.min(1, Math.hypot(dx, dy)) };
}

export function prefersLightInk(hex: string): boolean {
  const channels = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 < 0.179;
}

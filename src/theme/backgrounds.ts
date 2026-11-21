export const backgrounds = {
  default: { label: 'Default', color: '#FFF8EF' },
  peach: { label: 'Peach', color: '#FFE1CF' },
  mint: { label: 'Mint', color: '#DCEEDC' },
  lavender: { label: 'Lavender', color: '#EAE0F5' },
  lemon: { label: 'Lemon', color: '#FFF0BD' },
} as const;

export const imageBackgrounds = {
  pomelo: require('../../assets/pomelo-logo.jpg'),
  citrus: require('../../assets/pomelo-banner.png'),
};

export function backgroundColor(value: string): string | undefined {
  return value in backgrounds ? backgrounds[value as keyof typeof backgrounds].color : undefined;
}

export function backgroundImage(value: string) {
  if (value in imageBackgrounds) return imageBackgrounds[value as keyof typeof imageBackgrounds];
  return value.startsWith('file:') || value.startsWith('blob:') ? { uri: value } : undefined;
}

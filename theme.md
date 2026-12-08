# Pomelo theme

Use React Native Paper Material Design 3, system typography and automatic system
light/dark selection. Warm paper surfaces, pomelo-rind green primary, citrus
secondary. Colors live in `src/theme/tokens/colors.ts`; never in screens.

Use the family spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
Use the family radii: small 6, medium 10, large 14, xl 18, dialog 12, pill 999.
Paper owns elevations and typography. The foundation uses flat outlined cards,
not bespoke shadows or downloaded fonts.

Text/on-surface, primary/on-primary, primary-container/on-container and
error/on-error pairs are checked for WCAG AA (4.5:1) in both modes by tests.
Disabled controls are not used as the only way to convey status.

Use a virtualized masonry notes grid with two columns on phones and additional
columns on wider screens. Preview cards have equal widths capped at 240 dp,
independent of note count; a lone note never expands to fill the grid.
Card previews are bounded; the editor shows the full note. Search, archive and
pin actions have explicit labels. Keep decorative work off startup/save paths.

Pastel note backgrounds and bundled/local images are defined in
`src/theme/backgrounds.ts`. Keep text readable on images with a surface scrim.
Put note search in the top bar, flanked by navigation and the user avatar or
Pomelo logo. The full-height sidebar organizes Notes, Archive, Trash, Labels
and Settings. On narrow Android screens it overlays the notes and closes on an
outside tap; otherwise it pushes the grid aside and can stay open while switching
sections. Respect reduced motion. There is no bottom navigation bar.

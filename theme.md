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

Use a two-column, virtualized Keep-inspired notes grid for version 0.1.0.
Card previews are bounded; the editor shows the full note. Search, archive and
pin actions have explicit labels. Keep decorative work off startup/save paths.

Pastel note backgrounds and bundled/local images are defined in
`src/theme/backgrounds.ts`. Keep text readable on images with a surface scrim.
The centered Pomelo brand and right-side menu follow the release plan rather
than copying Google's branding or account controls. There is no bottom bar.

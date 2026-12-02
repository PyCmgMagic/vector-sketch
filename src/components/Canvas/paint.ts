// Document paints are colors, including on the minimap. Never resolve SVG
// paint-server URLs supplied by an imported document.
export function paint(value: string) {
  const color = value.trim();
  return /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([a-z\d%.,+\s/-]*\))$/i.test(color)
    ? color : 'none';
}

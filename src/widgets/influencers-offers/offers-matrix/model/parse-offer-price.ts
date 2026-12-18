export function parseOfferPrice(raw: string): number | null {
  const input = raw.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(input)) return null;

  const value = Number(input);
  const [whole, fraction] = input.split(".");
  const exceedsMaximum = Number(whole) === Number.MAX_SAFE_INTEGER && /[1-9]/.test(fraction ?? "");
  return Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER && !exceedsMaximum ? value : null;
}

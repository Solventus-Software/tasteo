/** Spanish tax id check, shared by the server and the forms. No imports. */
const SPANISH_NIF_REGEX =
  /^([0-9]{8}[A-Z]|[XYZ][0-9]{7}[A-Z]|[A-HJ-NP-SUVW][0-9]{7}[A-J0-9])$/i;

const NIF_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";
const CIF_LETTERS = "JABCDEFGHI";

/** Validates a Spanish NIF, NIE or CIF including its control character. */
export function isValidSpanishNif(raw: string): boolean {
  const nif = raw.toUpperCase().trim();
  if (!SPANISH_NIF_REGEX.test(nif)) return false;

  const body = nif.slice(0, 8).replace(/^[XYZ]/, (c) => String("XYZ".indexOf(c)));
  if (/^\d{8}$/.test(body)) return NIF_LETTERS[Number(body) % 23] === nif[8];

  const digits = nif.slice(1, 8).split("").map(Number);
  const sum = digits.reduce((total, digit, i) => {
    if (i % 2 === 1) return total + digit;
    const doubled = digit * 2;
    return total + (doubled > 9 ? doubled - 9 : doubled);
  }, 0);
  const control = (10 - (sum % 10)) % 10;
  const last = nif[8];
  if (/[PQRSNW]/.test(nif[0])) return last === CIF_LETTERS[control];
  if (/[ABEH]/.test(nif[0])) return last === String(control);
  return last === String(control) || last === CIF_LETTERS[control];
}

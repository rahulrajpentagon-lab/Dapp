export function isRetiredInterest(value: string) {
  const key = value.trim().toLowerCase();
  return key === 'real meet' || key === 'real_meet';
}

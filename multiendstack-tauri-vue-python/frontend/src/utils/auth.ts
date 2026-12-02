export function validPassword(password: string) {
  return Array.from(password).length >= 6 && new TextEncoder().encode(password).length <= 72;
}
export function returnPath(path: string | null) {
  return path?.startsWith('/') &&
    !path.startsWith('//') &&
    !/[\\\r\n\t]/.test(path) &&
    !path.startsWith('/login')
    ? path
    : '/dashboard';
}

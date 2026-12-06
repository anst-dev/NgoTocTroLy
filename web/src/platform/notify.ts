/**
 * Cầu nối thông báo platform (thay Toast/Snackbar của Android).
 * Controller ứng dụng sẽ gọi setPlatformNotifier(controller.notify) lúc khởi tạo.
 */
let notifier: (message: string) => void = () => {};

export function setPlatformNotifier(fn: (message: string) => void): void {
  notifier = fn;
}

export function platformToast(message: string): void {
  notifier(message);
}

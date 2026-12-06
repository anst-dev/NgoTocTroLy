/**
 * Biểu tượng "Từ đường" (nhà thờ họ) vẽ riêng cho Ngô Tộc AI — thay cho Icons.Filled.TempleBuddhist của Android.
 * Nét vẽ giống lucide (stroke 2, đầu nét tròn) để trộn cùng bộ icon lucide mà không lệch tông:
 * mái hiên cong hai đầu vút lên, xà, hai cột, cửa bàn thờ và nền.
 */
export function AncestralHallIcon({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1.5 6.6c1.6 1.3 3.3 1.8 5.4 1 2-.7 3.6-1.8 5.1-3.2 1.5 1.4 3.1 2.5 5.1 3.2 2.1.8 3.8.3 5.4-1" />
      <path d="M4.5 12h15" />
      <path d="M6.5 12v8.5M17.5 12v8.5" />
      <path d="M10 20.5v-5.5h4v5.5" />
      <path d="M3.5 20.5h17" />
    </svg>
  );
}

// `import.meta.glob` của Vite (test quét mã nguồn).
/// <reference types="vite/types/importMeta.d.ts" />

// Vite `?raw`: đọc nội dung file thành chuỗi (dùng trong test kiểm nguồn/cấu hình).
declare module '*?raw' {
  const content: string;
  export default content;
}

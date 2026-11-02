// Vite `?raw`: đọc nội dung file thành chuỗi (dùng trong test kiểm nguồn/cấu hình).
declare module '*?raw' {
  const content: string;
  export default content;
}

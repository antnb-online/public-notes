import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '../../shared/constants';

/** Kiểm ảnh trước khi gửi; trả thông báo lỗi hoặc null. Server vẫn kiểm lại bằng magic bytes. */
export function checkImage(file: File) {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Chỉ nhận ảnh JPG, PNG, WebP hoặc GIF';
  }
  if (file.size > IMAGE_MAX_BYTES) return 'Ảnh lớn quá, chọn ảnh dưới 5MB nhé';
  return null;
}

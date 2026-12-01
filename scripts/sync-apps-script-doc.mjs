import { readFile, writeFile } from 'node:fs/promises'

const sourcePath = new URL('../google-apps-script/Code.gs', import.meta.url)
const docsPath = new URL('../docs/google-apps-script.md', import.meta.url)
const script = (await readFile(sourcePath, 'utf8')).trimEnd()

const document = [
  '# Cập nhật Google Apps Script',
  '',
  'File chuẩn của Apps Script là [google-apps-script/Code.gs](../google-apps-script/Code.gs). Nút **Sao chép mã Apps Script** trong app cũng lấy nội dung trực tiếp từ file này.',
  '',
  '## Cập nhật Web App',
  '',
  '1. Mở Google Sheet đang kết nối với app.',
  '2. Chọn **Tiện ích mở rộng → Apps Script**.',
  '3. Thay toàn bộ nội dung Code.gs bằng mã bên dưới. Điền lại SPREADSHEET_ID hoặc SECRET_PASSCODE nếu cấu hình của bạn đang cần các giá trị đó.',
  '4. Nhấn **Lưu**.',
  '5. Chọn **Triển khai → Quản lý bản triển khai**, sửa Web App, chọn **Phiên bản mới**, rồi **Triển khai**.',
  '6. Mở lại app và tải dữ liệu từ Sheet.',
  '',
  '> Chỉ lưu code chưa cập nhật endpoint đang chạy; hãy triển khai phiên bản mới của Web App.',
  '',
  '## Mã nguồn',
  '',
  '```javascript',
  script,
  '```',
  '',
].join('\n')

await writeFile(docsPath, document, 'utf8')

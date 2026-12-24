// Đọc CV/JD từ file thật bằng thư viện đi kèm app (mọi địa chỉ bên ngoài đều bị chặn trong helpers.js).
import JSZip from 'jszip'
import { test, expect, loginDemo } from './helpers.js'

const TEXT = 'Nguyễn Văn An. Dự án: website bán hàng dùng React và SQL, nhóm 3 người, mình phụ trách giao diện và đường dẫn.'

async function docx(text) {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`)
  return zip.generateAsync({ type: 'nodebuffer' })
}

test('đọc file PDF và Word tiếng Việt', async ({ page, context }) => {
  const maker = await context.newPage()
  await maker.setContent(`<p style="font-family: Arial, sans-serif">${TEXT}</p>`)
  const pdf = await maker.pdf()
  await maker.close()

  await loginDemo(page)
  await page.goto('#/cv-interview')
  await page.locator('#cv-file').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: pdf })
  await expect(page.locator('#cv')).toHaveValue(/Nguyễn Văn An.*phụ trách giao diện/s)
  await page.locator('#jd-file').setInputFiles({ name: 'jd.docx', mimeType: 'application/octet-stream', buffer: await docx(TEXT) })
  await expect(page.locator('#jd')).toHaveValue(/Nguyễn Văn An.*phụ trách giao diện/s)

  await page.locator('#cv-file').setInputFiles({ name: 'hỏng.pdf', mimeType: 'application/pdf', buffer: Buffer.from('không phải pdf') })
  await expect(page.locator('.mic-error')).toBeVisible()
})
